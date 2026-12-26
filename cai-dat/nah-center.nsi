; File cài đặt của Nah Center: bấm là cài cho riêng tài khoản Windows của bạn, không cần quyền admin, xong thì tự mở app.
; /S: cài im lặng (app tự gọi khi cập nhật), /MO: xong thì mở app.
Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!define TEN "Nah Center"
!define KHOA "Software\Microsoft\Windows\CurrentVersion\Uninstall\NahCenter"
Name "${TEN}"
OutFile "${RA}"
InstallDir "$LOCALAPPDATA\Programs\Nah Center"
RequestExecutionLevel user
ShowInstDetails show
ShowUninstDetails show
BrandingText " "
VIProductVersion "${BAN}.0"
VIAddVersionKey "ProductName" "${TEN}"
VIAddVersionKey "FileDescription" "${TEN}"
VIAddVersionKey "FileVersion" "${BAN}"
VIAddVersionKey "LegalCopyright" "MIT"
!define MUI_ICON "${NGUON}\resources\app\src\icon.ico"
!define MUI_UNICON "${NGUON}\resources\app\src\icon.ico"
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_NOAUTOCLOSE
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Vietnamese"
LangString DANG_CHAY ${LANG_ENGLISH} "Nah Center is running from this folder. Click OK to close it and continue. Claude sessions still working in it will be stopped."
LangString DANG_CHAY ${LANG_VIETNAMESE} "Nah Center đang chạy. Bấm OK để đóng nó rồi cài tiếp. Phiên Claude đang làm dở trong đó sẽ bị dừng."
LangString TAI ${LANG_ENGLISH} "Downloading Claude Code from npm. This can take a few minutes."
LangString TAI ${LANG_VIETNAMESE} "Đang tải Claude Code từ npm, có thể mất vài phút."
LangString CU32 ${LANG_ENGLISH} "Nah Center needs 64-bit Windows 10 (version 1809) or later."
LangString CU32 ${LANG_VIETNAMESE} "Nah Center cần Windows 10 bản 64-bit (1809) trở lên."

LangString SAI_CHO ${LANG_ENGLISH} "This uninstaller only works from inside the Nah Center folder. Nothing was removed. Use Windows Settings > Apps instead."
LangString SAI_CHO ${LANG_VIETNAMESE} "Trình gỡ này chỉ chạy được trong folder của Nah Center. Chưa xóa gì cả. Bạn gỡ trong Settings > Apps của Windows nhé."

; đóng mọi tiến trình chạy từ đúng folder này; Nah Center cài kiểu khác thì không đụng tới
!macro DONG_APP
  nsExec::Exec `powershell.exe -NoProfile -NonInteractive -Command "Get-Process | Where-Object { $$_.Path -and $$_.Path.StartsWith('$INSTDIR\', 'OrdinalIgnoreCase') } | Stop-Process -Force; Start-Sleep -Milliseconds 800"`
  Pop $0
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(CU32)" /SD IDOK
    Abort
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\Nah Center.exe"
    ; đang chạy thì Windows không cho mở file để ghi (đổi tên thì vẫn cho, nên không dò bằng cách đó được)
    StrCpy $1 0
    ${Do}
      ClearErrors
      FileOpen $2 "$INSTDIR\Nah Center.exe" a
      ${IfNot} ${Errors}
        FileClose $2
        ${ExitDo}
      ${EndIf}
      ${If} ${Silent}
        IntOp $1 $1 + 1
        ${If} $1 > 30
          !insertmacro DONG_APP
          ${ExitDo}
        ${EndIf}
        Sleep 500
      ${Else}
        MessageBox MB_OKCANCEL|MB_ICONINFORMATION "$(DANG_CHAY)" IDOK +2
        Abort
        !insertmacro DONG_APP
        ${ExitDo}
      ${EndIf}
    ${Loop}
  ${EndIf}
FunctionEnd

Section
  SetOutPath "$INSTDIR"
  ; thay phần của app, giữ lại Claude Code đã tải
  RMDir /r "$INSTDIR\resources\app\src"
  RMDir /r "$INSTDIR\resources\app\bin"
  File /r "${NGUON}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Nah Center.lnk" "$INSTDIR\Nah Center.exe" '"$INSTDIR\resources\app"' "$INSTDIR\resources\app\src\icon.ico"
  WriteRegStr HKCU "${KHOA}" "DisplayName" "${TEN}"
  WriteRegStr HKCU "${KHOA}" "DisplayVersion" "${BAN}"
  WriteRegStr HKCU "${KHOA}" "Publisher" "nhatanhnay"
  WriteRegStr HKCU "${KHOA}" "URLInfoAbout" "https://github.com/nhatanhnay/nahcenter"
  WriteRegStr HKCU "${KHOA}" "DisplayIcon" "$INSTDIR\resources\app\src\icon.ico"
  WriteRegStr HKCU "${KHOA}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KHOA}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KHOA}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${KHOA}" "NoModify" 1
  WriteRegDWORD HKCU "${KHOA}" "NoRepair" 1
  DetailPrint "$(TAI)"
  System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1")'
  nsExec::ExecToLog '"$INSTDIR\Nah Center.exe" "$INSTDIR\resources\app\bin\sau-cai.js"'
  Pop $0
  System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t n)'
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${KHOA}" "EstimatedSize" "$0"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/MO" $R1
  ${IfNot} ${Errors}
  ${OrIfNot} ${Silent}
    SetOutPath "$LOCALAPPDATA"
    Exec '"$INSTDIR\Nah Center.exe" "$INSTDIR\resources\app"'
  ${EndIf}
  SetAutoClose true
SectionEnd

; bị chép ra chỗ khác rồi chạy thì không được đụng tới đồ ở đó
Function un.onInit
  ${IfNot} ${FileExists} "$INSTDIR\resources\app\ban-cai.json"
    MessageBox MB_ICONSTOP "$(SAI_CHO)" /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "Uninstall"
  !insertmacro DONG_APP
  System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1")'
  nsExec::Exec '"$INSTDIR\Nah Center.exe" "$INSTDIR\resources\app\bin\sau-cai.js" --go'
  Pop $0
  Delete "$SMPROGRAMS\Nah Center.lnk"
  DeleteRegKey HKCU "${KHOA}"
  DeleteRegKey HKCU "Software\Classes\CLSID\{7C1E5B0A-3D52-4F0B-9B7E-2A6D4C81F3E9}"
  SetOutPath "$TEMP"
  !include "${XOA}"
  RMDir /r "$LOCALAPPDATA\nahcenter\codex"      ; Codex app tải về cho phiên ChatGPT; đăng nhập và lịch sử nằm ở .codex nên không đụng tới
  RMDir "$LOCALAPPDATA\nahcenter"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
