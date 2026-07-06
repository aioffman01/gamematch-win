# 1. 백그라운드 서명 감시 루프 실행
Write-Host "1. 백그라운드 서명 감시 루프를 기동합니다..."
$job = Start-Job -FilePath "sign_loop.ps1"

# 2. 프론트엔드 빌드
Write-Host "2. 프론트엔드 정적 파일 빌드를 진행합니다 (npm run build)..."
npm run build

# 3. 디버그 컴파일 및 복사
Write-Host "3. 카고 디버그 빌드를 진행합니다..."
$debugBuildResult = C:\Users\redof\.cargo\bin\cargo.exe build --manifest-path src-tauri/Cargo.toml
if ($LASTEXITCODE -eq 0) {
    Write-Host "디버그 컴파일 성공! 배포 폴더 복사를 수행합니다."
    Copy-Item -Path 'src-tauri\target\debug\tauri-app.exe' -Destination 'setup.d.debug\GameMatch.exe' -Force
} else {
    Write-Error "디버그 컴파일 실패!"
}

# 4. 릴리즈 컴파일 및 복사
Write-Host "4. 카고 릴리즈 빌드를 진행합니다..."
$releaseBuildResult = C:\Users\redof\.cargo\bin\cargo.exe build --release --manifest-path src-tauri/Cargo.toml
if ($LASTEXITCODE -eq 0) {
    Write-Host "릴리즈 컴파일 성공! 배포 폴더 및 정적 파일 동기화를 수행합니다."
    Copy-Item -Path 'src-tauri\target\release\tauri-app.exe' -Destination 'setup.d\GameMatch.exe' -Force
    Copy-Item -Path 'dist\*' -Destination 'setup.d' -Recurse -Force
} else {
    Write-Error "릴리즈 컴파일 실패!"
}

# 5. 백그라운드 잡 종료 및 로그 회수
Write-Host "5. 백그라운드 서명 잡을 정지하고 수집된 감시 서명 로그를 출력합니다..."
if ($job -ne $null) {
    Stop-Job $job
    $watcherLogs = Receive-Job $job
    Write-Host "=== [서명 감시 프로세스 로그] ==="
    Write-Host $watcherLogs
    Write-Host "================================="
    Remove-Job $job
}
