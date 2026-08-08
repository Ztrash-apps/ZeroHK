#Requires AutoHotkey v2.0
#SingleInstance Force
ExitApp()

+b:: {
    imagePath := "C:\Fotos\O'Brien.jpg"
    variants := ["Hola"]
    msg := variants[Random(1, variants.Length)]
    sendImageThenText(imagePath, msg, 1200)
}

sendImageThenText(imagePath, text, waitMs := 1200) {
    if !FileExist(imagePath)
        return
    oldClipboard := ClipboardAll()
    A_Clipboard := ""
    safeImagePath := StrReplace(imagePath, "'", "''")
    quote := Chr(34)
    command := "powershell.exe -NoProfile -NonInteractive -Command " quote "Set-Clipboard -LiteralPath '" safeImagePath "'" quote
    RunWait(command, , "Hide")
    if !ClipWait(2) {
        A_Clipboard := oldClipboard
        return
    }
    Send("^v")
    Sleep(waitMs)
    Send("{Enter}")
    SendText(text)
    A_Clipboard := oldClipboard
}
