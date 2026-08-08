#Requires AutoHotkey v2.0
#SingleInstance Force
ExitApp()

^!SC027:: {
    SendText("Ctrl + Alt + Ñ")
}

+F2:: {
    SendText("Mayús + F2")
}

<^>!SC01A:: {
    SendText("Alt Gr + acento")
}

^XButton1:: {
    SendText("Ctrl + botón lateral 1")
}

!WheelDown:: {
    SendText("Alt + rueda abajo")
}
