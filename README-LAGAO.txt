AKGEC CAMPUS RIDE v4 — PlayRidge me lagana
ZIP ko D:\Downloads me rakho, PowerShell me chalao:
  Expand-Archive -Force "D:\Downloads\akgec-campus-ride-playridge-30dec.zip" -DestinationPath "D:\Projects\KhelPop"
  powershell -ExecutionPolicy Bypass -File "D:\Projects\KhelPop\lagao-card.ps1"
  cd D:\Projects\KhelPop
  npm run build
  npm run dev
Browser me http://localhost:3000 — home par AKGEC Campus Ride card dikhega.
Phone par test karke hi git add/commit/push karna.
