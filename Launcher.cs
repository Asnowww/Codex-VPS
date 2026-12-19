using System;
using System.IO;
using System.IO.Compression;
using System.Diagnostics;
using System.Windows.Forms;
using System.Reflection;
using System.Threading;
[assembly:AssemblyTitle("Codex Portable")]
[assembly:AssemblyVersion("0.2.5.0")]
class Launcher {
 static void Unpack(string resource,string target){
  Directory.CreateDirectory(target);
  using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(resource))
  using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
   foreach(var item in zip.Entries){
    var p=Path.GetFullPath(Path.Combine(target,item.FullName));
    if(!p.StartsWith(target+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new IOException("Invalid archive path");
    if(item.Name.Length==0)continue;
    if(resource=="runtime" && item.FullName=="resources/default_app.asar")continue;
    Directory.CreateDirectory(Path.GetDirectoryName(p));
    item.ExtractToFile(p);
   }
  }
 }
 [STAThread] static int Main(string[] args){
  try{
   var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CodexPortable","runtime",Assembly.GetExecutingAssembly().ManifestModule.ModuleVersionId.ToString("N"));
   using(var mutex=new Mutex(false,@"Local\CodexPortableExtractV1")){
    try{mutex.WaitOne();}catch(AbandonedMutexException){}
    try{
     if(!Directory.Exists(folder)){
      var temp=folder+"-"+Guid.NewGuid().ToString("N");
      Unpack("runtime",temp);
      Unpack("app",Path.Combine(temp,"resources","app"));
      File.Move(Path.Combine(temp,"electron.exe"),Path.Combine(temp,"CodexPortable.exe"));
      Directory.Move(temp,folder);
     }
    }finally{mutex.ReleaseMutex();}
   }
   bool test=args.Length==1&&args[0]=="--smoke-test";
   var start=new ProcessStartInfo(Path.Combine(folder,"CodexPortable.exe"),test?"--smoke-test":"");
   start.WorkingDirectory=folder;start.UseShellExecute=false;
   start.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
   start.EnvironmentVariables.Remove("NODE_OPTIONS");
   var proc=Process.Start(start);
   if(test){proc.WaitForExit();return proc.ExitCode;}
   return 0;
  }catch(Exception e){MessageBox.Show(e.Message,"Codex Portable");return 1;}
 }
}
