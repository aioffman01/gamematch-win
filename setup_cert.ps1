# 1. 자체 서명 인증서 생성 (코드 서명용)
$cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject "CN=GameMatchLocal" -CertStoreLocation "Cert:\CurrentUser\My"

# 2. 신뢰할 수 있는 루트 인증 기관 등록
$rootStore = New-Object System.Security.Cryptography.X509Certificates.X509Store -ArgumentList "Root", "CurrentUser"
$rootStore.Open([System.Security.Cryptography.X509Certificates.OpenFlags]::ReadWrite)
$rootStore.Add($cert)
$rootStore.Close()

# 3. 신뢰할 수 있는 게시자 등록
$pubStore = New-Object System.Security.Cryptography.X509Certificates.X509Store -ArgumentList "TrustedPublisher", "CurrentUser"
$pubStore.Open([System.Security.Cryptography.X509Certificates.OpenFlags]::ReadWrite)
$pubStore.Add($cert)
$pubStore.Close()

Write-Host "인증서 생성 및 시스템 신뢰 등록이 완료되었습니다."
Write-Host "Thumbprint: " $cert.Thumbprint
