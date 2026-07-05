use std::fs;
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[derive(serde::Serialize)]
struct CsvData {
    path: String,
    content: String,
}

#[tauri::command]
fn load_csv(app: tauri::AppHandle) -> Result<Option<CsvData>, String> {
    let file_path = app.dialog()
        .file()
        .add_filter("CSV Files", &["csv"])
        .blocking_pick_file();

    if let Some(path) = file_path {
        let path_buf = match path {
            tauri_plugin_dialog::FilePath::Path(p) => p,
            _ => return Err("지원하지 않는 파일 경로 형식입니다.".to_string()),
        };
        let content = fs::read_to_string(&path_buf)
            .map_err(|e| format!("파일을 읽는 도중 오류가 발생했습니다: {}", e))?;
        let path_str = path_buf.to_string_lossy().to_string();
        Ok(Some(CsvData {
            path: path_str,
            content,
        }))
    } else {
        Ok(None)
    }
}

#[tauri::command]
fn save_csv(app: tauri::AppHandle, content: String) -> Result<Option<String>, String> {
    let file_path = app.dialog()
        .file()
        .add_filter("CSV Files", &["csv"])
        .blocking_save_file();

    if let Some(path) = file_path {
        let path_buf = match path {
            tauri_plugin_dialog::FilePath::Path(p) => p,
            _ => return Err("지원하지 않는 파일 경로 형식입니다.".to_string()),
        };
        fs::write(&path_buf, content)
            .map_err(|e| format!("파일을 저장하는 도중 오류가 발생했습니다: {}", e))?;
        let path_str = path_buf.to_string_lossy().to_string();
        Ok(Some(path_str))
    } else {
        Ok(None)
    }
}

// 프로세스 완전 종료 커맨드
#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

// Rust 보안 우회형 대진표 결과 새 창 생성 커맨드 (1200 * 900)
#[tauri::command]
async fn open_result_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(existing_win) = app.get_webview_window("match-result") {
        let _ = existing_win.close();
    }

    let result_window = tauri::WebviewWindowBuilder::new(
        &app,
        "match-result",
        tauri::WebviewUrl::App("index.html?window=result".into())
    )
    .title("🏸 배드민턴 복식 대진표 매칭 결과")
    .inner_size(1200.0, 900.0)
    .resizable(true)
    .decorations(true)
    .center()
    .build();

    match result_window {
        Ok(_) => Ok(()),
        Err(e) => Err(format!("새 창을 생성하는 중 오류가 발생했습니다: {}", e)),
    }
}

// Rust 보안 우회형 사용자 등록/수정 전용 새 창 생성 커맨드 (500 * 700)
#[tauri::command]
async fn open_user_form_window(app: tauri::AppHandle, edit_id: Option<String>) -> Result<(), String> {
    if let Some(existing_win) = app.get_webview_window("user-form") {
        let _ = existing_win.close();
    }

    let url = match &edit_id {
        Some(id) => format!("index.html?window=userForm&editId={}", id),
        None => "index.html?window=userForm".to_string(),
    };

    let title = match &edit_id {
        Some(_) => "👤 사용자 정보 수정",
        None => "👤 신규 사용자 등록",
    };

    let form_window = tauri::WebviewWindowBuilder::new(
        &app,
        "user-form",
        tauri::WebviewUrl::App(url.into())
    )
    .title(title)
    .inner_size(500.0, 700.0)
    .resizable(false)
    .decorations(true)
    .center()
    .build();

    match form_window {
        Ok(_) => Ok(()),
        Err(e) => Err(format!("등록 창을 생성하는 중 오류가 발생했습니다: {}", e)),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            load_csv,
            save_csv,
            exit_app,
            open_result_window,
            open_user_form_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
