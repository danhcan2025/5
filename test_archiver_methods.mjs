import { ZipArchive } from "archiver"; 
const z = new ZipArchive(); 
console.log(typeof z.glob, typeof z.finalize);
