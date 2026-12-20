!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\${BUNDLEID}.mailto" "" "${PRODUCTNAME} email link"
  WriteRegStr SHCTX "Software\Classes\${BUNDLEID}.mailto" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\${BUNDLEID}.mailto\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\${BUNDLEID}.mailto\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr SHCTX "Software\${BUNDLEID}\Capabilities" "ApplicationName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "Software\${BUNDLEID}\Capabilities" "ApplicationDescription" "Email for Gmail and IMAP accounts"
  WriteRegStr SHCTX "Software\${BUNDLEID}\Capabilities\URLAssociations" "mailto" "${BUNDLEID}.mailto"
  WriteRegStr SHCTX "Software\RegisteredApplications" "${BUNDLEID}" "Software\${BUNDLEID}\Capabilities"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue SHCTX "Software\RegisteredApplications" "${BUNDLEID}"
  DeleteRegKey SHCTX "Software\${BUNDLEID}"
  DeleteRegKey SHCTX "Software\Classes\${BUNDLEID}.mailto"
!macroend
