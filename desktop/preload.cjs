'use strict';
const {contextBridge,ipcRenderer}=require('electron');
// Expose only parameterless commands; no renderer-supplied URLs, paths or versions.
if(process.isMainFrame)contextBridge.exposeInMainWorld('HuyNativeUpdate',Object.freeze({status:()=>ipcRenderer.invoke('huyide:update:status'),check:()=>ipcRenderer.invoke('huyide:update:check'),download:()=>ipcRenderer.invoke('huyide:update:download'),install:()=>ipcRenderer.invoke('huyide:update:install')}));

// Renderer never receives a filesystem or OS credential-store handle.
if(process.isMainFrame)contextBridge.exposeInMainWorld('HuyRememberedSession',Object.freeze({seal:(scope,uid,value)=>ipcRenderer.invoke('huyide:remember:seal',scope,uid,value),open:(scope,uid,cipher)=>ipcRenderer.invoke('huyide:remember:open',scope,uid,cipher)}));
