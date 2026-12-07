import {app,BrowserWindow,Menu,dialog,shell,session} from 'electron';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync,mkdirSync} from 'node:fs';
import {startDesktopServer} from './server.mjs';
import {importLibrary} from './import-library.mjs';

app.setName('愈见');
// A stable location independent of the app's filename and installation folder.
app.setPath('userData',process.env.YUJIAN_USER_DATA_DIR??join(app.getPath('appData'),'YuJian'));
let service,window,closing=false;
if(!app.requestSingleInstanceLock()){app.quit();}
else {
  app.on('second-instance',()=>{window?.show();window?.focus();});
  app.on('window-all-closed',()=>app.quit());
  app.on('before-quit',event=>{
    if(service&&!closing){event.preventDefault();closing=true;service.close().finally(()=>{service=undefined;app.quit();});}
  });
  app.whenReady().then(async()=>{
    const directory=join(app.getPath('userData'),'library');
    mkdirSync(app.getPath('userData'),{recursive:true,mode:0o700});
    const source=process.env.YUJIAN_IMPORT_DIR;
    if(source&&!existsSync(directory))importLibrary(source,directory);
    // Keep the origin stable so browser preferences survive application restarts.
    service=await startDesktopServer({assets:join(dirname(fileURLToPath(import.meta.url)),'../dist'),directory,port:47831});
    const ses=session.defaultSession;
    await ses.cookies.set(service.cookie);
    ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
    ses.webRequest.onBeforeRequest((details,callback)=>{
      const url=new URL(details.url);
      callback({cancel:!(['blob:','data:','devtools:'].includes(url.protocol)||url.origin===service.origin)});
    });
    window=new BrowserWindow({title:'愈见',width:1440,height:960,minWidth:900,minHeight:640,show:false,
      backgroundColor:'#f6f8fa',webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}});
    window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    window.webContents.on('will-navigate',(event,url)=>{if(new URL(url).origin!==service.origin)event.preventDefault();});
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      {label:'愈见',submenu:[{role:'about'},{type:'separator'},{role:'hide'},{role:'hideOthers'},{role:'unhide'},{type:'separator'},{role:'quit'}]},
      {label:'编辑',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
      {label:'显示',submenu:[{role:'reload'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},
      {label:'资料',submenu:[{label:'在 Finder 中查看资料库',click:()=>shell.openPath(directory)}]},
      {role:'windowMenu'}
    ]));
    await window.loadURL(service.origin);
    window.show();
  }).catch(error=>{console.error('Desktop startup:',error.message);dialog.showErrorBox('愈见启动失败','无法启动本地资料服务。请检查资料目录权限、磁盘空间及程序文件是否完整，以及本机 47831 端口是否已被占用。现有资料不会被覆盖。');app.quit();});
}
