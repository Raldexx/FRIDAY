; Releases up to 4.9 were installed as "FRIDAY". Windows treats a new product name as a
; different program, so remove the old copy once the new one is in place.
!define OLD_NAME "FRIDAY"

!macro NSIS_HOOK_POSTINSTALL
  ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${OLD_NAME}" "InstallLocation"
  StrCpy $R0 $R0 -1 1 ; strip the surrounding quotes
  ${If} $R0 != ""
  ${AndIf} $R0 != $INSTDIR
  ${AndIf} ${FileExists} "$R0\uninstall.exe"
    StrCpy $R1 0
    ${If} ${FileExists} "$DESKTOP\${OLD_NAME}.lnk"
      StrCpy $R1 1
    ${EndIf}

    ; No /UPDATE flag, so the old shortcuts are removed too. A silent uninstall keeps app data.
    ; "_?=" makes ExecWait wait for the uninstaller; it must come last and stay unquoted.
    ExecWait '"$R0\uninstall.exe" /S _?=$R0'
    Delete "$R0\uninstall.exe"
    RMDir "$R0"

    ; An update run does not create shortcuts that are missing, so put them back.
    ${IfNot} ${FileExists} "$SMPROGRAMS\${PRODUCTNAME}.lnk"
      CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
      !insertmacro SetLnkAppUserModelId "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    ${EndIf}
    ${If} $R1 = 1
    ${AndIfNot} ${FileExists} "$DESKTOP\${PRODUCTNAME}.lnk"
      CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
      !insertmacro SetLnkAppUserModelId "$DESKTOP\${PRODUCTNAME}.lnk"
    ${EndIf}
  ${EndIf}
!macroend
