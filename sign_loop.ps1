$cert = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Thumbprint -eq "F31081ABDD8C73D9C3A2B80B362C3FC1BB552EA7" }
$targetPath = "c:\Users\redof\Documents\Antigravity\GameMatch\src-tauri\target"

Write-Host "실시간 서명 감시 루프 기동중... 대상 폴더: $targetPath"

while ($true) {
    if (Test-Path $targetPath) {
        Get-ChildItem -Path $targetPath -Filter "*.exe" -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
            $filePath = $_.FullName
            $sig = Get-AuthenticodeSignature $filePath -ErrorAction SilentlyContinue
            if ($sig.Status -ne "Valid") {
                try {
                    $file = [System.IO.File]::Open($filePath, 'Open', 'ReadWrite', 'None')
                    $file.Close()
                    Write-Host "서명 시작: $filePath"
                    $res = Set-AuthenticodeSignature -FilePath $filePath -Certificate $cert -ErrorAction SilentlyContinue
                    Write-Host "서명 결과: $($res.Status) ($filePath)"
                } catch {
                    # 아직 파일 잠금상태이면 다음 루프에서 재시도
                }
            }
        }
    }
    Start-Sleep -Milliseconds 100
}
