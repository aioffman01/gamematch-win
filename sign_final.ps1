$cert = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -like "*GameMatchLocal*" } | Select-Object -First 1
Write-Host "디버그 실행파일 서명 진행..."
Set-AuthenticodeSignature -FilePath "setup.d.debug\GameMatch.exe" -Certificate $cert

Write-Host "릴리즈 실행파일 서명 진행..."
Set-AuthenticodeSignature -FilePath "setup.d\GameMatch.exe" -Certificate $cert

Write-Host "이전 프로세스 정리..."
Stop-Process -Name GameMatch -ErrorAction SilentlyContinue

Write-Host "최신 앱 기동..."
Start-Process "setup.d.debug\GameMatch.exe"
Write-Host "모든 절차가 완료되었습니다."
