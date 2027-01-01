using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Diagnostics;
using System.Windows.Forms;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using Microsoft.Win32;

[assembly: AssemblyProduct("seWer")]
class Setup : Form {
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    static Stream Resource(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }
    static string Folder(Environment.SpecialFolder f) { return Environment.GetFolderPath(f); }
    static readonly string root = Path.Combine(Folder(Environment.SpecialFolder.LocalApplicationData), @"Programs\seWer-Qt");
    readonly Image banner = Image.FromStream(Resource("banner"));
    Rectangle button { get { return done ? new Rectangle(119,259,184,58) : new Rectangle(190,259,240,58); } }
    readonly Rectangle dismiss = new Rectangle(317,259,184,58);
    readonly CheckBox desktop = new CheckBox {
        Text="Создать ярлык на рабочем столе", Checked=true, AutoSize=true,
        ForeColor=Color.Gainsboro, BackColor=Color.Black, FlatStyle=FlatStyle.Flat,
        UseVisualStyleBackColor=false, TabStop=true
    };
    bool done, secondary, pressedSecondary;
    readonly Timer timer = new Timer { Interval=15 };
    readonly Stopwatch clock = new Stopwatch();
    double shown;
    volatile int target;
    readonly System.Drawing.Text.PrivateFontCollection fonts = new System.Drawing.Text.PrivateFontCollection();
    IntPtr memory;
    protected override void Dispose(bool disposing) {
        if (disposing && memory!=IntPtr.Zero) {
            timer.Dispose(); fonts.Dispose(); banner.Dispose();
            Marshal.FreeCoTaskMem(memory); memory=IntPtr.Zero;
        }
        base.Dispose(disposing);
    }
    readonly Rectangle close = new Rectangle(574,6,40,40);
    float scale;
    bool hover, overClose, busy, pressed;

    Point drag;
    bool moving;

    [STAThread]
    static void Main(string[] args) {
        AppContext.SetSwitch("Switch.System.IO.UseLegacyPathHandling",false); AppContext.SetSwitch("Switch.System.IO.BlockLongPaths",false); SetProcessDPIAware();
        Application.EnableVisualStyles();
        if (args.Length == 2 && args[0] == "--update") {
            try {
                int pid;
                if (!Int32.TryParse(args[1],out pid) || pid<=0) throw new ArgumentException();
                string app=Path.Combine(root,"app");
                string exe=Path.Combine(app,"seWer.exe");
                if (!File.Exists(exe) || !File.Exists(Path.Combine(root,"Remove.exe")))
                    throw new IOException("Установленная версия не найдена.");
                Process previous=null;
                try { previous=Process.GetProcessById(pid); }
                catch (ArgumentException) { /* Already closed */ }
                using (previous) {
                    if (previous!=null && !previous.WaitForExit(30000))
                        throw new IOException("Закройте seWer и повторите обновление.");
                }
                Install(root, delegate {}, true, false);
                Process.Start(new ProcessStartInfo(exe) { WorkingDirectory=app });
            } catch (Exception ex) {
                MessageBox.Show("Не удалось завершить обновление.\n"+ex.Message,"seWer");
                Environment.ExitCode=1;
            }
            return;
        }
        if (args.Length == 1 && args[0] == "--verify") {
            string temp = Directory.CreateDirectory(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,Guid.NewGuid().ToString("N").Substring(0,12))).FullName;
            try {
                using (var form = new Setup())
                using (var bmp = new Bitmap(form.Width,form.Height)) {
                    if (!form.desktop.Checked) throw new InvalidOperationException();
                    string startMenu=Path.Combine(temp,"Programs"), desktopDir=Path.Combine(temp,"Desktop");
                    string exe=Path.Combine(temp,"app","seWer.exe");
                    for (int i=0;i<2;++i) {
                        Install(temp, delegate {}, false, form.desktop.Checked);
                        Shortcuts.Verify(startMenu,exe);
                        Shortcuts.Verify(desktopDir,exe);
                    }
                    Shortcuts.Remove(desktopDir,exe);
                    Install(temp, delegate {}, false, false);
                    Shortcuts.Verify(startMenu,exe);
                    if (Directory.GetFiles(desktopDir,"*.lnk").Length!=0) throw new InvalidDataException();
                    // DrawToBitmap skips child controls on a hidden parent.
                    form.ShowInTaskbar=false;
                    form.Opacity=0;
                    form.Show();
                    if (!form.desktop.Visible || !form.ClientRectangle.Contains(form.desktop.Bounds) ||
                        form.desktop.Bounds.Bottom>form.button.Top*form.scale) throw new InvalidDataException();
                    form.DrawToBitmap(bmp,form.ClientRectangle);
                    bmp.Save(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"setup-preview.png"));
                    form.desktop.Visible=false;
                    form.busy=true; form.shown=64;
                    form.DrawToBitmap(bmp,form.ClientRectangle);
                    bmp.Save(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"setup-progress.png"));
                    form.busy=false; form.done=true;
                    form.DrawToBitmap(bmp,form.ClientRectangle);
                    bmp.Save(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"setup-done.png"));
                }
            } finally { Directory.Delete(temp,true); }
            return;
        }
        Application.Run(new Setup());
    }

    Setup() {
        Text = "Установка seWer";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.Black;
        DoubleBuffered = true;
        using (var stream = Resource("font"))
        using (var reader = new BinaryReader(stream)) {
            var bytes = reader.ReadBytes((int)stream.Length);
            memory = Marshal.AllocCoTaskMem(bytes.Length);
            Marshal.Copy(bytes,0,memory,bytes.Length);
            fonts.AddMemoryFont(memory,bytes.Length);
        }
        timer.Tick += (s,e) => {
            double dt=Math.Min(50,clock.Elapsed.TotalMilliseconds);
            clock.Restart();
            double gap=target-shown;
            shown+=Math.Min(dt*0.095,gap*(1-Math.Exp(-dt/145)));
            if (target==100 && shown>=99.6) {
                shown=100; timer.Stop(); Finish();
            }
            Invalidate();
        };
        using (var g = CreateGraphics()) scale = g.DpiX / 96f;
        scale = Math.Min(scale,Screen.PrimaryScreen.WorkingArea.Height / 410f);
        ClientSize = new Size((int)(620*scale),(int)(357*scale));
        desktop.Font = new Font("Segoe UI", 13f*scale, FontStyle.Regular, GraphicsUnit.Pixel);
        Controls.Add(desktop);
        var size=desktop.GetPreferredSize(Size.Empty);
        desktop.Location=new Point((ClientSize.Width-size.Width)/2,(int)(243*scale)-size.Height/2);
        using (var path = Pill(ClientRectangle,24*scale)) Region = new Region(path);
        KeyPreview=true;
        FormClosing += (s,e) => e.Cancel = busy && e.CloseReason == CloseReason.UserClosing;
        KeyDown += (s,e) => {
            if (e.KeyCode == Keys.Escape) Close();
            if (e.KeyCode == Keys.Enter || (e.KeyCode == Keys.Space && !desktop.Focused)) StartInstall();
        };
    }

    static GraphicsPath Pill(RectangleF r,float radius) {
        var p = new GraphicsPath();
        float d = radius*2;
        p.AddArc(r.X,r.Y,d,d,180,90);
        p.AddArc(r.Right-d,r.Y,d,d,270,90);
        p.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);
        p.AddArc(r.X,r.Bottom-d,d,d,90,90);
        p.CloseFigure();
        return p;
    }

    protected override void OnPaint(PaintEventArgs e) {
        var g = e.Graphics;
        g.ScaleTransform(scale,scale);
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit; g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.SetClip(new Rectangle(0,22,620,207));
        g.DrawImage(banner,0,22,620,262);
        g.ResetClip();
        using (var edge = Pill(new RectangleF(0.5f,0.5f,619,356),24))
        using (var pen = new Pen(Color.FromArgb(52,52,52))) g.DrawPath(pen,edge);
        if (!busy) using (var pen = new Pen(overClose ? Color.White : Color.Gray,1.7f)) {
            g.DrawLine(pen,589,21,599,31);
            g.DrawLine(pen,599,21,589,31);
        }
        DrawButton(g,button,busy ? ((int)shown)+" %" : done ? "Открыть" : "Установить",hover,pressed,true);
        if (done) DrawButton(g,dismiss,"Закрыть",secondary,pressedSecondary,false);
    }

    void DrawButton(Graphics g, Rectangle r, string label, bool hot, bool down, bool primary) {
        if (hot && down) r.Inflate(-3,-1);
        for (int i=20;i>0;i--) {
            var halo=Rectangle.Inflate(r,i,i);
            using (var path=Pill(halo,halo.Height/2f))
            using (var brush=new SolidBrush(Color.FromArgb((hot?6:primary?3:1)*(20-i)/20,255,255,255)))
                g.FillPath(brush,path);
        }
        int tone=hot?88:primary?60:32;
        using (var path=Pill(r,r.Height/2f))
        using (var fill=new LinearGradientBrush(r,Color.FromArgb(tone,tone,tone),Color.FromArgb(12,12,12),90f))
        using (var rim=new Pen(Color.FromArgb(hot?190:primary?116:65,255,255,255))) {
            g.FillPath(fill,path);
            if (busy && shown>0) {
                float width=(float)(r.Width*shown/100);
                using (var light=new LinearGradientBrush(r,Color.FromArgb(154,154,154),Color.FromArgb(61,61,61),90f)) {
                    g.SetClip(path);
                    float edge=r.X+width;
                    float fade=Math.Min(16,Math.Min(width,r.Width-width));
                    g.FillRectangle(light,r.X,r.Y,width+fade,r.Height);
                    if (fade>0.01f) {
                        using (var soft=new LinearGradientBrush(new PointF(edge-fade,0),new PointF(edge+fade,0),
                            Color.FromArgb(0,0,0,0),Color.FromArgb(190,0,0,0))) {
                            soft.WrapMode=WrapMode.TileFlipX;
                            g.FillRectangle(soft,edge-fade,r.Y,2*fade,r.Height);
                        }
                    }
                    g.ResetClip();
                }
            }
            g.DrawPath(rim,path);
        }
        using (var letters=new GraphicsPath()) {
            using (var family=fonts.Families[0])
                letters.AddString(label,family,(int)FontStyle.Bold,25,Point.Empty,StringFormat.GenericTypographic);
            var box=letters.GetBounds();
            using (var m=new Matrix()) {
                m.Translate(r.X+(r.Width-box.Width)/2-box.X,r.Y+(r.Height-box.Height)/2-box.Y);
                letters.Transform(m);
            }
            box=letters.GetBounds();
            using (var shadow=new Pen(Color.FromArgb(110,0,0,0),4) { LineJoin=LineJoin.Round })
                g.DrawPath(shadow,letters);
            box.Inflate(0,2);
            using (var pearl=new LinearGradientBrush(box,Color.White,Color.Silver,90f)) {
                pearl.InterpolationColors=new ColorBlend {
                    Colors=new[]{Color.White,Color.White,Color.FromArgb(228,228,228),Color.FromArgb(165,165,165)},
                    Positions=new[]{0f,.3f,.72f,1f}
                };
                using (var stroke=new Pen(pearl,2.1f) { LineJoin=LineJoin.Round }) g.DrawPath(stroke,letters);
                g.FillPath(pearl,letters);
            }
        }
    }
    Point Logical(MouseEventArgs e) { return new Point((int)(e.X/scale),(int)(e.Y/scale)); }
    protected override void OnMouseMove(MouseEventArgs e) {
        if (moving) { Location = new Point(MousePosition.X-drag.X,MousePosition.Y-drag.Y); return; }
        bool h = !busy && button.Contains(Logical(e)), c = !busy && close.Contains(Logical(e));
        bool second=done && dismiss.Contains(Logical(e));
        if (h == hover && c == overClose && secondary==second) return;
        secondary=second;
        hover=h; overClose=c;
        Cursor = h || c || second ? Cursors.Hand : Cursors.Default;
        Invalidate();
    }
    protected override void OnMouseLeave(EventArgs e) { secondary=hover=overClose=false; Invalidate(); }
    protected override void OnMouseDown(MouseEventArgs e) {
        if (e.Button != MouseButtons.Left) return;
        OnMouseMove(e);
        if (overClose) { Close(); return; }
        pressedSecondary=secondary; pressed=hover; moving=!hover && !secondary; drag=e.Location; Invalidate();
    }
    protected override void OnMouseUp(MouseEventArgs e) {
        bool start = pressed && button.Contains(Logical(e));
        bool quit=pressedSecondary && dismiss.Contains(Logical(e));
        pressedSecondary=moving=pressed=false; if (quit) { Close(); return; } Invalidate();
        if (start) StartInstall();
    }

    async void StartInstall() {
        if (busy) return;
        if (done) { Launch(); return; }
        bool createDesktop=desktop.Checked;
        desktop.Visible=false;
        busy=true; hover=false; shown=target=0; clock.Restart(); timer.Start(); Cursor=Cursors.Default; Invalidate();
        try {
            await Task.Run(() => Install(root, n => target=n, true, createDesktop));
        } catch (Exception ex) {
            timer.Stop(); busy=false; desktop.Visible=true; Invalidate();
            MessageBox.Show(this,"Закройте seWer и повторите установку.\n"+ex.Message,Text);
            return;
        }
    }

    async void Finish() {
        await Task.Delay(180);
        busy=false; done=true; Invalidate();
    }

    void Launch() {
        try {
            string dir = Path.Combine(root,"app");
            Process.Start(new ProcessStartInfo(Path.Combine(dir,"seWer.exe")) { WorkingDirectory=dir });
        } catch (Exception ex) { MessageBox.Show(this,"seWer установлен. Ошибка запуска.\n"+ex.Message,Text); }
        busy=false; Close();
    }

    static void Install(string dir, Action<int> progress, bool register, bool createDesktop) {
        if (Directory.Exists(Path.Combine(dir,"app")) && !File.Exists(Path.Combine(dir,"Remove.exe"))) throw new IOException(dir);
        Directory.CreateDirectory(dir);
        string stage = Path.Combine(dir,Guid.NewGuid().ToString("N").Substring(0,12));
        string app = Path.Combine(dir,"app"), old = stage+".old";
        string exe = Path.Combine(app,"seWer.exe");
        if (File.Exists(exe)) using (File.Open(exe,FileMode.Open,FileAccess.ReadWrite,FileShare.None)) {}
        Directory.CreateDirectory(stage);
        try {
            using (var zip = new ZipArchive(Resource("app"))) {
                long total=0,done=0;
                int last=-1;
                foreach (var entry in zip.Entries) total+=entry.Length;
                foreach (var entry in zip.Entries) {
                    string path = Path.GetFullPath(Path.Combine(stage,entry.FullName));
                    if (!path.StartsWith(stage+"\\",StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    if (entry.Name.Length>0) entry.ExtractToFile(path);
                    done+=entry.Length;
                    int n=(int)(done*98/total);
                    if (n!=last) progress(last=n);
                }
            }
            string remove = Path.Combine(dir,"Remove.exe");
            File.Copy(Path.Combine(stage,"Remove.exe"),remove,true);
            File.Delete(Path.Combine(stage,"Remove.exe"));
            if (Directory.Exists(app)) Directory.Move(app,old);
            try { Directory.Move(stage,app); }
            catch { if (Directory.Exists(old)) Directory.Move(old,app); throw; }
            if (Directory.Exists(old)) Directory.Delete(old,true);
            if (register) {
                using (var key=Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\seWer-Qt")) {
                    key.SetValue("DisplayName","seWer (Qt)");
                    key.SetValue("DisplayVersion",Assembly.GetExecutingAssembly().GetName().Version.ToString(3));
                    string icon = key.GetValue("DisplayIcon") as string;
                    if (!File.Exists(icon)) key.SetValue("DisplayIcon",exe);
                    key.SetValue("UninstallString","\""+remove+"\"");
                }
            }
            Shortcuts.Create(register ? Folder(Environment.SpecialFolder.Programs) : Path.Combine(dir,"Programs"),exe);
            if (createDesktop)
                Shortcuts.Create(register ? Folder(Environment.SpecialFolder.DesktopDirectory) : Path.Combine(dir,"Desktop"),exe);
            progress(100);
        } finally { if (Directory.Exists(stage)) Directory.Delete(stage,true); }
    }
}





