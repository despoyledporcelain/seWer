using System;
using System.IO;

internal static class Shortcuts {
    const string Name = "seWer (Qt).lnk";

    static dynamic Open(string path) {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        return shell.CreateShortcut(path);
    }

    static bool Targets(dynamic link, string exe) {
        return String.Equals((string)link.TargetPath, exe, StringComparison.OrdinalIgnoreCase);
    }

    public static void Create(string folder, string exe) {
        if (String.IsNullOrEmpty(folder)) throw new DirectoryNotFoundException();
        Directory.CreateDirectory(folder);
        string path = Path.Combine(folder, Name);
        dynamic link = Open(path);
        bool existing = File.Exists(path);
        if (existing && !Targets(link, exe)) return;
        link.TargetPath = exe;
        link.WorkingDirectory = Path.GetDirectoryName(exe);
        if (!existing) link.IconLocation = exe + ",0";
        link.Arguments = "";
        link.Save();
    }

    public static void Remove(string folder, string exe) {
        if (String.IsNullOrEmpty(folder)) return;
        string path = Path.Combine(folder, Name);
        if (File.Exists(path) && Targets(Open(path), exe)) File.Delete(path);
    }

    public static void Verify(string folder, string exe) {
        string path = Path.Combine(folder, Name);
        if (!File.Exists(path) || !File.Exists(exe)) throw new FileNotFoundException(path);
        dynamic link = Open(path);
        if (!Targets(link, exe) || !String.Equals((string)link.WorkingDirectory,
                Path.GetDirectoryName(exe), StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException(path);
    }
}
