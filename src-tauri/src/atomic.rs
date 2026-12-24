use std::fs::{self, File};
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::thread;
use std::time::Duration;
use uuid::Uuid;

/// Resolves a project-relative POSIX path strictly inside `root`.
/// Rejects absolute paths, Windows drive prefixes, `..` traversal, and
/// symlinks whose existing target escapes `root`.
pub fn resolve_safe_path(root: &Path, rel_path: &str) -> Result<PathBuf, String> {
    let trimmed = rel_path.trim().trim_start_matches('/');
    if trimmed.is_empty() {
        return Ok(root.to_path_buf());
    }

    let candidate = Path::new(trimmed);
    let mut resolved = root.to_path_buf();

    for component in candidate.components() {
        match component {
            Component::Normal(part) => resolved.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(format!("Unsafe path rejected: '{}'", rel_path));
            }
        }
    }

    // Symlink containment check: when `root` exists on disk, canonicalize the
    // deepest existing ancestor of `resolved` and verify it stays inside `root`.
    if let Ok(canonical_root) = root.canonicalize() {
        let mut probe = resolved.as_path();
        while !probe.exists() {
            match probe.parent() {
                Some(parent) => probe = parent,
                None => break,
            }
        }
        if probe.exists() {
            if let Ok(canonical_probe) = probe.canonicalize() {
                if !canonical_probe.starts_with(&canonical_root) {
                    return Err(format!(
                        "Symlink escape outside project root rejected: '{}'",
                        rel_path
                    ));
                }
            }
        }
    }

    Ok(resolved)
}

/// Converts an absolute path inside `root` back to a POSIX-style relative path.
pub fn to_relative_posix(root: &Path, full_path: &Path) -> Option<String> {
    let rel = full_path.strip_prefix(root).ok()?;
    let parts: Vec<String> = rel
        .components()
        .filter_map(|c| match c {
            Component::Normal(os) => Some(os.to_string_lossy().into_owned()),
            _ => None,
        })
        .collect();
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("/"))
    }
}

/// Atomically writes `content` to `target` by writing to a sibling `.write-<uuid>.tmp`
/// file, syncing it to disk, and renaming over `target`.
/// Includes a short retry loop on rename to handle transient locks from cloud sync
/// clients (Dropbox, OneDrive, Google Drive) or antivirus scanners on Windows.
pub fn write_file_atomic(target: &Path, content: &str) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| format!("Target has no parent directory: {:?}", target))?;

    fs::create_dir_all(parent)
        .map_err(|e| format!("Failed to create parent directories for {:?}: {}", target, e))?;

    let tmp_name = format!(".write-{}.tmp", Uuid::new_v4());
    let tmp_path = parent.join(tmp_name);

    let write_result = (|| -> Result<(), String> {
        let mut file = File::create(&tmp_path)
            .map_err(|e| format!("Failed to create temp file {:?}: {}", tmp_path, e))?;
        file.write_all(content.as_bytes())
            .map_err(|e| format!("Failed to write temp file {:?}: {}", tmp_path, e))?;
        file.sync_all()
            .map_err(|e| format!("Failed to sync temp file {:?}: {}", tmp_path, e))?;
        Ok(())
    })();

    if let Err(err) = write_result {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }

    let mut last_err = None;
    for attempt in 0..4 {
        match fs::rename(&tmp_path, target) {
            Ok(()) => return Ok(()),
            Err(e) => {
                last_err = Some(e);
                thread::sleep(Duration::from_millis(25 * (attempt + 1)));
            }
        }
    }

    let _ = fs::remove_file(&tmp_path);
    Err(format!(
        "Failed to atomically rename {:?} -> {:?}: {}",
        tmp_path,
        target,
        last_err.map(|e| e.to_string()).unwrap_or_default()
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn rejects_path_traversal() {
        let root = Path::new("/tmp/my-project");
        assert!(resolve_safe_path(root, "../secret.txt").is_err());
        assert!(resolve_safe_path(root, "Manuscript/../../secret.txt").is_err());
    }

    #[test]
    fn resolves_valid_relative_paths() {
        let root = Path::new("/tmp/my-project");
        let resolved = resolve_safe_path(root, "Manuscript/01-opening/2026-12-24_120000.md")
            .expect("should resolve valid path");
        assert_eq!(
            resolved,
            root.join("Manuscript")
                .join("01-the-opening".replace("the-", ""))
                .join("2026-12-24_120000.md")
        );
    }

    #[test]
    fn atomic_write_creates_and_overwrites_cleanly() {
        let dir = tempdir().unwrap();
        let file = dir.path().join("Manuscript/01-intro/2026-12-24_120000.md");

        write_file_atomic(&file, "First version").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "First version");

        write_file_atomic(&file, "Second version").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "Second version");

        // Ensure no leftover .tmp files exist
        let parent = file.parent().unwrap();
        let leftover: Vec<_> = fs::read_dir(parent)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(leftover.is_empty());
    }
}
