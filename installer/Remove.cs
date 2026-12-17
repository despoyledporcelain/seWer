using System;
using System.IO;
using System.Windows.Forms;
using System.Diagnostics;
using Microsoft.Win32;

class Remove {
    [STAThread]
    static void Main() {
        string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\seWer-Qt");
        if (!String.Equals(Application.ExecutablePath, Path.Combine(dir, "Remove.exe"), StringComparison.OrdinalIgnoreCase)) return;
        if (MessageBox.Show("Удалить seWer с этого компьютера?", "seWer", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
        try {
            string app = Path.Combine(dir, "app");
            if (Directory.Exists(app)) {
                if (File.Exists(Path.Combine(app, "seWer.exe"))) using (File.Open(Path.Combine(app, "seWer.exe"), FileMode.Open, FileAccess.ReadWrite, FileShare.None)) {}
                Directory.Delete(app, true);
            }
            string exe = Path.Combine(app, "seWer.exe");
            Shortcuts.Remove(Environment.GetFolderPath(Environment.SpecialFolder.Programs), exe);
            Shortcuts.Remove(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), exe);
            Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\seWer-Qt", false);
            Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"cmd.exe"),
                @"/d /c %SystemRoot%\System32\ping.exe -n 3 127.0.0.1 >nul & del Remove.exe & cd .. & rd seWer-Qt") {
                WorkingDirectory = dir, UseShellExecute = false, CreateNoWindow = true });
        } catch (Exception e) { MessageBox.Show("Закройте seWer и повторите удаление.\n" + e.Message); }
    }
}

