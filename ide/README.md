# Fors Plotter Serie for Arduino IDE 2

Shows the full plotter in a tab of Arduino IDE 2, on the port chosen in the IDE.

1. Quit Arduino IDE.
2. Copy this `.vsix` file into the `plugins` folder, and create that folder if it isn't there:
   - Windows: `C:\Users\<your name>\.arduinoIDE\plugins`
   - macOS and Linux: `~/.arduinoIDE/plugins`
3. Start the IDE and press **Fors Plotter** at the bottom right.

The plotter lets go of the port by itself while the IDE uploads, and connects again after. To remove the extension, delete the file from `plugins` and restart the IDE.
