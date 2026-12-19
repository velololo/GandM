// The optional picture is local to this browser. Keep it out of frequent save writes.
const storageKey='raptor.gandm.background';
const raster=/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

export function loadBackground() {
  try {
    const data=localStorage.getItem(storageKey);
    if (raster.test(data)) document.body.style.setProperty('--custom',`url("${data}")`);
  } catch { /* The built-in garden is the fallback when storage is disabled. */ }
}

export async function setBackground(file) {
  if (file.size>1024*1024) throw new Error('Выберите изображение до 1 МБ');
  const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
  if (!raster.test(data)) throw new Error('Нужен файл PNG, JPEG или WebP');
  const image=new Image();
  image.src=data;
  await image.decode();
  localStorage.setItem(storageKey,data);
  loadBackground();
}
