use crate::atomic::to_relative_posix;
use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChangeEvent {
    pub kind: String,
    pub path: String,
}

pub struct ProjectWatcher {
    _watcher: RecommendedWatcher,
}

impl ProjectWatcher {
    pub fn start(root: PathBuf, app: AppHandle) -> Result<Self, String> {
        let root_clone = root.clone();

        let mut watcher = RecommendedWatcher::new(
            move |res: Result<Event, notify::Error>| {
                if let Ok(event) = res {
                    let kind = match event.kind {
                        EventKind::Create(_) => "created",
                        EventKind::Modify(_) => "modified",
                        EventKind::Remove(_) => "deleted",
                        _ => return,
                    };

                    for path in event.paths {
                        // Ignore our own atomic write temp files and .git internals
                        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                            if name.starts_with(".write-") && name.ends_with(".tmp") {
                                continue;
                            }
                        }

                        if let Some(rel) = to_relative_posix(&root_clone, &path) {
                            if rel.starts_with(".git/") || rel == ".git" {
                                continue;
                            }
                            let _ = app.emit(
                                "project-fs-change",
                                FileChangeEvent {
                                    kind: kind.to_string(),
                                    path: rel,
                                },
                            );
                        }
                    }
                }
            },
            Config::default(),
        )
        .map_err(|e| format!("Failed to create filesystem watcher: {}", e))?;

        watcher
            .watch(&root, RecursiveMode::Recursive)
            .map_err(|e| format!("Failed to watch project folder {:?}: {}", root, e))?;

        Ok(Self { _watcher: watcher })
    }
}
