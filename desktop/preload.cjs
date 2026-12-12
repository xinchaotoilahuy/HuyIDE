'use strict';
const {contextBridge,ipcRenderer}=require('electron');
// Expose only parameterless commands; no renderer-supplied URLs, paths or versions.
if(process.isMainFrame)contextBridge.exposeInMainWorld('HuyNativeUpdate',Object.freeze({status:()=>ipcRenderer.invoke('huyide:update:status'),check:()=>ipcRenderer.invoke('huyide:update:check'),download:()=>ipcRenderer.invoke('huyide:update:download'),install:()=>ipcRenderer.invoke('huyide:update:install')}));
