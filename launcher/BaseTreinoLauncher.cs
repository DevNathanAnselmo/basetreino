using System;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Threading;

namespace BaseTreinoLauncher
{
    internal static class Program
    {
        private const string ProjectDir = @"C:\Users\Nathan\.gemini\antigravity\scratch\basetreino";
        private const string Url = "http://127.0.0.1:4174";
        private const int Port = 4174;

        [STAThread]
        private static void Main()
        {
            if (!IsPortOpen("127.0.0.1", Port))
            {
                StartPreviewServer();
                WaitForPort("127.0.0.1", Port, 8000);
            }

            OpenAppWindow(Url);
        }

        private static bool IsPortOpen(string host, int port)
        {
            try
            {
                using (var client = new TcpClient())
                {
                    var result = client.BeginConnect(host, port, null, null);
                    var success = result.AsyncWaitHandle.WaitOne(TimeSpan.FromMilliseconds(350));
                    if (!success) return false;
                    client.EndConnect(result);
                    return true;
                }
            }
            catch
            {
                return false;
            }
        }

        private static void StartPreviewServer()
        {
            var viteBin = Path.Combine(ProjectDir, "node_modules", "vite", "bin", "vite.js");
            var args = File.Exists(viteBin)
                ? "\"" + viteBin + "\" preview --host 127.0.0.1 --port " + Port
                : "node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port " + Port;

            var psi = new ProcessStartInfo
            {
                FileName = "node",
                Arguments = args,
                WorkingDirectory = ProjectDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            Process.Start(psi);
        }

        private static void WaitForPort(string host, int port, int timeoutMs)
        {
            var sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                if (IsPortOpen(host, port)) return;
                Thread.Sleep(200);
            }
        }

        private static void OpenAppWindow(string url)
        {
            string[] chromeCandidates =
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Google", "Chrome", "Application", "chrome.exe")
            };

            foreach (var chrome in chromeCandidates)
            {
                if (File.Exists(chrome))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = chrome,
                        Arguments = "--app=" + url + " --profile-directory=Default --window-size=1360,880 --start-maximized",
                        UseShellExecute = false
                    });
                    return;
                }
            }

            string[] edgeCandidates =
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe")
            };

            foreach (var edge in edgeCandidates)
            {
                if (File.Exists(edge))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = edge,
                        Arguments = "--app=" + url + " --window-size=1360,880 --start-maximized",
                        UseShellExecute = false
                    });
                    return;
                }
            }

            Process.Start(new ProcessStartInfo
            {
                FileName = url,
                UseShellExecute = true
            });
        }
    }
}
