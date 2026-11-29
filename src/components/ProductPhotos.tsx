import { useEffect, useRef, useState } from "react";
import { apiRequest, errorMessage } from "../lib/api";

export type Photo = { url: string; alt: string };

const MAX_EDGE = 2400;
const ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

/**
 * Shrinks very large photos (phone cameras produce 4000px+, 5–12 MB) before upload so the
 * site and Shopify stay fast. GIFs are sent untouched to keep animation.
 */
async function prepare(file: File): Promise<Blob> {
  if (file.type === "image/gif" || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file; // the server explains formats it can't accept
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 3 * 1024 * 1024) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp"; // WebP keeps transparency
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.88));
  return blob && blob.size < file.size ? blob : file;
}

export async function uploadPhoto(file: File): Promise<string> {
  const body = await prepare(file);
  const result = await apiRequest<{ url: string }>("/api/seller/media", {
    method: "POST",
    headers: { "content-type": body.type || "application/octet-stream" },
    body,
  });
  return result.url;
}

/** Thumbnails + "Upload from device" + "Add by link". The first photo is the main one. */
export function PhotoPicker({ photos, onChange, altFallback }: { photos: Photo[]; onChange: (photos: Photo[]) => void; altFallback: string }) {
  const [uploading, setUploading] = useState(0);
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(photos);
  latest.current = photos;

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setMessage("");
    const chosen = Array.from(files).slice(0, Math.max(0, 12 - latest.current.length));
    if (chosen.length < files.length) setMessage("A product can have up to 12 photos.");
    setUploading((count) => count + chosen.length);
    for (const file of chosen) {
      try {
        const url = await uploadPhoto(file);
        onChange([...latest.current, { url, alt: altFallback }]);
        latest.current = [...latest.current, { url, alt: altFallback }];
      } catch (error) {
        setMessage(`${file.name}: ${errorMessage(error)}`);
      } finally {
        setUploading((count) => count - 1);
      }
    }
    if (input.current) input.current.value = "";
  }

  function addLink() {
    const url = link.trim();
    if (!url) return;
    if (!/^https:\/\//i.test(url) && !url.startsWith("/")) {
      setMessage("Links must start with https://");
      return;
    }
    onChange([...photos, { url, alt: altFallback }]);
    setLink("");
    setMessage("");
  }

  const move = (index: number) => onChange([photos[index], ...photos.filter((_, i) => i !== index)]);
  const remove = (index: number) => onChange(photos.filter((_, i) => i !== index));

  return (
    <div className="photo-picker">
      {photos.length > 0 && (
        <ul className="photo-picker__grid">
          {photos.map((photo, index) => (
            <li key={`${photo.url}-${index}`}>
              <img src={photo.url} alt={photo.alt} loading="lazy" />
              {index === 0 ? <span className="photo-picker__main">Main</span> : (
                <button type="button" className="table-action" onClick={() => move(index)}>Make main</button>
              )}
              <button type="button" className="photo-picker__remove" aria-label={`Remove photo ${index + 1}`} onClick={() => remove(index)}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="photo-picker__actions">
        <button type="button" className="btn btn--secondary" disabled={uploading > 0 || photos.length >= 12} onClick={() => input.current?.click()}>
          {uploading ? `Uploading ${uploading}…` : "Upload from device"}
        </button>
        <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(event) => void addFiles(event.target.files)} />
        <span className="photo-picker__link">
          <input value={link} onChange={(event) => setLink(event.target.value)} placeholder="…or paste an https:// image link" aria-label="Image link"
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addLink(); } }} />
          <button type="button" className="table-action" onClick={addLink}>Add</button>
        </span>
      </div>
      <p className="field-note">JPEG, PNG, WebP or GIF. Large photos are resized automatically. The first photo is the main one.</p>
      {message && <p className="field-note" role="alert" style={{ color: "#8a3b2e" }}>{message}</p>}
    </div>
  );
}

/** For the "Add a product" form: keeps the form's imageUrl / extraImages fields filled. */
export function PhotoField() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const form = anchor.current?.closest("form");
    const clear = () => setPhotos([]);
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  return (
    <div ref={anchor} className="photo-field">
      <span className="photo-field__label">Photos <span className="field-note">Required to publish</span></span>
      <PhotoPicker photos={photos} onChange={setPhotos} altFallback="" />
      <input type="hidden" name="imageUrl" value={photos[0]?.url ?? ""} />
      <input type="hidden" name="extraImages" value={photos.slice(1).map((photo) => photo.url).join("\n")} />
    </div>
  );
}

/** "Photos" action on a catalogue row: replace or add photos of an existing product. */
export function ProductPhotosEditor({ product, onChanged }: { product: { id: string; name: string; images: Photo[] }; onChanged: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [photos, setPhotos] = useState<Photo[]>(product.images);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function open() {
    setPhotos(product.images);
    setMessage("");
    dialog.current?.showModal();
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      await apiRequest(`/api/seller/products/${encodeURIComponent(product.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ images: photos.map((photo) => ({ url: photo.url, alt: photo.alt.trim().length >= 2 ? photo.alt : product.name })) }),
      });
      dialog.current?.close();
      onChanged();
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="table-action" type="button" onClick={open}>Photos</button>
      <dialog ref={dialog} className="photo-dialog" aria-label={`Photos for ${product.name}`}>
        <h2>Photos · {product.name}</h2>
        <PhotoPicker photos={photos} onChange={setPhotos} altFallback={product.name} />
        {message && <p className="form-message form-message--error" role="alert">{message}</p>}
        <div className="photo-dialog__footer">
          <button type="button" className="btn btn--secondary" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save photos"}</button>
        </div>
      </dialog>
    </>
  );
}
