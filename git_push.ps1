Write-Host "깃 파일 스테이징 진행중..."
git add .

Write-Host "깃 커밋 진행중..."
git commit -m "Feat: Add multi-filters (gender, team, group) and implement self-signed code signing automation for AppLocker bypass"

Write-Host "원격 저장소(GitHub) 푸시 진행중..."
git push origin main

Write-Host "깃 업로드가 무사히 완료되었습니다!"
