use crate::atomic::{resolve_safe_path, to_relative_posix, write_file_atomic};
use crate::watcher::ProjectWatcher;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, State};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub path: String,
    pub is_dir: bool,
    pub modified_ms: u64,
    pub size_bytes: u64,
}

pub struct ActiveProject {
    pub root: PathBuf,
    pub _watcher: Option<ProjectWatcher>,
}

pub struct AppState {
    pub project: Mutex<Option<ActiveProject>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            project: Mutex::new(None),
        }
    }
}

fn get_active_root(state: &State<AppState>) -> Result<PathBuf, String> {
    let guard = state
        .project
        .lock()
        .map_err(|_| "Failed to lock project state".to_string())?;
    guard
        .as_ref()
        .map(|p| p.root.clone())
        .ok_or_else(|| "No active project is currently open".to_string())
}

fn collect_entries(root: &Path, current: &Path, out: &mut Vec<FileEntry>) -> Result<(), String> {
    let entries = fs::read_dir(current)
        .map_err(|e| format!("Failed to read directory {:?}: {}", current, e))?;

    for entry in entries.flatten() {
        let path = entry.path();
        let file_name = entry.file_name().to_string_lossy().into_owned();

        // Skip temp files and .git metadata
        if file_name == ".git" || (file_name.starts_with(".write-") && file_name.ends_with(".tmp")) {
            continue;
        }

        let metadata = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };

        let is_dir = metadata.is_dir();
        let modified_ms = metadata
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        let size_bytes = if is_dir { 0 } else { metadata.len() };

        if let Some(rel) = to_relative_posix(root, &path) {
            out.push(FileEntry {
                path: rel,
                is_dir,
                modified_ms,
                size_bytes,
            });
        }

        if is_dir {
            collect_entries(root, &path, out)?;
        }
    }

    Ok(())
}

#[tauri::command]
pub fn open_project(
    root_path: String,
    create_if_missing: Option<bool>,
    app: AppHandle,
    state: State<AppState>,
) -> Result<String, String> {
    let root = PathBuf::from(&root_path);
    if !root.exists() {
        if create_if_missing.unwrap_or(false) {
            fs::create_dir_all(&root)
                .map_err(|e| format!("Failed to create project directory {:?}: {}", root, e))?;
        } else {
            return Err(format!("PROJECT_NOT_FOUND:{}", root_path));
        }
    }
    if !root.is_dir() {
        return Err(format!("Selected path is not a directory: {}", root_path));
    }

    let canonical = root.canonicalize().unwrap_or(root);
    let watcher = ProjectWatcher::start(canonical.clone(), app).ok();

    let mut guard = state
        .project
        .lock()
        .map_err(|_| "Failed to lock project state".to_string())?;
    // Dropping the previous ActiveProject automatically stops its watcher
    *guard = Some(ActiveProject {
        root: canonical.clone(),
        _watcher: watcher,
    });

    let raw_canonical = canonical.to_string_lossy();
    let display_path = if let Some(unc) = raw_canonical.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{}", unc)
    } else if let Some(stripped) = raw_canonical.strip_prefix(r"\\?\") {
        stripped.to_string()
    } else {
        raw_canonical.into_owned()
    };

    Ok(display_path)
}

#[tauri::command]
pub fn close_project(state: State<AppState>) -> Result<(), String> {
    let mut guard = state
        .project
        .lock()
        .map_err(|_| "Failed to lock project state".to_string())?;
    *guard = None;
    Ok(())
}

#[tauri::command]
pub fn list_files(dir: Option<String>, state: State<AppState>) -> Result<Vec<FileEntry>, String> {
    let root = get_active_root(&state)?;
    let target = match dir {
        Some(rel) if !rel.trim().is_empty() => resolve_safe_path(&root, &rel)?,
        _ => root.clone(),
    };

    if !target.exists() {
        return Ok(Vec::new());
    }

    let mut entries = Vec::new();
    collect_entries(&root, &target, &mut entries)?;
    entries.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(entries)
}

#[tauri::command]
pub fn read_file(path: String, state: State<AppState>) -> Result<String, String> {
    let root = get_active_root(&state)?;
    let full = resolve_safe_path(&root, &path)?;
    fs::read_to_string(&full).map_err(|e| format!("Failed to read '{}': {}", path, e))
}

#[tauri::command]
pub fn write_file(path: String, content: String, state: State<AppState>) -> Result<(), String> {
    let root = get_active_root(&state)?;
    let full = resolve_safe_path(&root, &path)?;
    write_file_atomic(&full, &content)
}

#[tauri::command]
pub fn create_dir(path: String, state: State<AppState>) -> Result<(), String> {
    let root = get_active_root(&state)?;
    let full = resolve_safe_path(&root, &path)?;
    fs::create_dir_all(&full).map_err(|e| format!("Failed to create directory '{}': {}", path, e))
}

#[tauri::command]
pub fn delete_entry(path: String, state: State<AppState>) -> Result<(), String> {
    let root = get_active_root(&state)?;
    let full = resolve_safe_path(&root, &path)?;
    if full == root {
        return Err("Refusing to delete the project root directory.".to_string());
    }
    if !full.exists() {
        return Ok(());
    }
    if full.is_dir() {
        fs::remove_dir_all(&full).map_err(|e| format!("Failed to delete folder '{}': {}", path, e))
    } else {
        fs::remove_file(&full).map_err(|e| format!("Failed to delete file '{}': {}", path, e))
    }
}

#[tauri::command]
pub fn rename_entry(
    old_path: String,
    new_path: String,
    state: State<AppState>,
) -> Result<(), String> {
    let root = get_active_root(&state)?;
    let old_full = resolve_safe_path(&root, &old_path)?;
    let new_full = resolve_safe_path(&root, &new_path)?;
    if let Some(parent) = new_full.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to prepare destination parent: {}", e))?;
    }
    fs::rename(&old_full, &new_full)
        .map_err(|e| format!("Failed to rename '{}' -> '{}': {}", old_path, new_path, e))
}

fn validate_yaml_settings_path(file_path: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(file_path.trim());
    if !path.is_absolute() {
        return Err("Global settings file path must be absolute.".to_string());
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if ext != "yaml" && ext != "yml" {
        return Err("Global settings file must be a .yaml or .yml file.".to_string());
    }
    Ok(path)
}

#[tauri::command]
pub fn read_global_settings_file(file_path: String) -> Result<String, String> {
    let path = validate_yaml_settings_path(&file_path)?;
    if !path.exists() {
        return Ok(String::new());
    }
    fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read global settings '{}': {}", file_path, e))
}

#[tauri::command]
pub fn write_global_settings_file(file_path: String, content: String) -> Result<(), String> {
    let path = validate_yaml_settings_path(&file_path)?;
    write_file_atomic(&path, &content)
}

#[tauri::command]
pub fn write_export_file(file_path: String, content: String) -> Result<(), String> {
    let path = PathBuf::from(file_path.trim());
    if !path.is_absolute() {
        return Err("Export file path must be absolute.".to_string());
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if ext != "html" && ext != "htm" {
        return Err("Export file must be an .html file.".to_string());
    }
    write_file_atomic(&path, &content)
}
