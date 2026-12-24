"use client";

import { useMemo, useRef, useState } from "react";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import { uploadPortraitBlob } from "@/lib/client/profile";
import {
  PORTRAIT_GALLERY,
  getGalleryPortrait,
  sortPortraitsByRelevance,
  type GalleryPortraitDef,
} from "@/lib/data/portraits";
import { RACES } from "@/lib/data/srd";
import type { CharacterPortrait, PortraitCrop } from "@/lib/rules/types";

type SourceTab = "gallery" | "upload" | "snapshot";

const DEFAULT_CROP: PortraitCrop = { x: 50, y: 28, zoom: 1 };

async function compressFileToWebpBlob(
  file: File,
  crop: PortraitCrop,
  outputSize = 512,
): Promise<{ blob: Blob; dataUrl: string }> {
  const bitmap = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Não foi possível ler a imagem selecionada."));
    };
    img.src = objectUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível neste navegador.");

  const minSide = Math.min(bitmap.naturalWidth, bitmap.naturalHeight);
  const srcSide = minSide / Math.max(1, crop.zoom);
  const maxOffsetX = Math.max(0, bitmap.naturalWidth - srcSide);
  const maxOffsetY = Math.max(0, bitmap.naturalHeight - srcSide);
  const sx = (crop.x / 100) * maxOffsetX;
  const sy = (crop.y / 100) * maxOffsetY;

  ctx.drawImage(bitmap, sx, sy, srcSide, srcSide, 0, 0, outputSize, outputSize);
  const dataUrl = canvas.toDataURL("image/webp", 0.85);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error("Falha ao processar a imagem."));
      },
      "image/webp",
      0.85,
    );
  });
  return { blob, dataUrl };
}

export interface PortraitStudioProps {
  name: string;
  raceId: string;
  classId: string;
  gender?: string;
  characterId?: string;
  tokenId?: string;
  portrait?: CharacterPortrait;
  allowLocalGuestFallback?: boolean;
  onChange: (portrait: CharacterPortrait | undefined) => void;
  onApplySuggestedAppearance?: (appearance: { eyes: string; hair: string; skin: string }) => void;
  onCapture3D?: () => Promise<string | null> | string | null;
}

export function PortraitStudio({
  name,
  raceId,
  classId,
  gender,
  characterId,
  tokenId,
  portrait,
  allowLocalGuestFallback = false,
  onChange,
  onApplySuggestedAppearance,
  onCapture3D,
}: PortraitStudioProps) {
  const [tab, setTab] = useState<SourceTab>(
    portrait?.kind === "upload"
      ? "upload"
      : portrait?.kind === "token-snapshot"
        ? "snapshot"
        : "gallery",
  );
  const [raceFilter, setRaceFilter] = useState<string>("");
  const [genderFilter, setGenderFilter] = useState<string>("");
  const [query, setQuery] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [uploadCrop, setUploadCrop] = useState<PortraitCrop>(DEFAULT_CROP);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedGallery =
    portrait?.kind === "gallery" ? getGalleryPortrait(portrait.id) : undefined;
  const currentCrop = portrait?.crop ?? DEFAULT_CROP;

  const filteredGallery = useMemo(() => {
    const ranked = sortPortraitsByRelevance({ raceId, classId, gender });
    const q = query
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    return ranked.filter((item) => {
      if (raceFilter && !item.raceIds.includes(raceFilter)) return false;
      if (genderFilter && item.gender !== genderFilter) return false;
      if (!q) return true;
      const hay = `${item.label} ${item.tags.join(" ")} ${item.raceIds.join(" ")} ${item.classIds.join(" ")}`
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [raceId, classId, gender, raceFilter, genderFilter, query]);

  function selectGalleryItem(item: GalleryPortraitDef) {
    setError(null);
    setStatus(null);
    onChange({ kind: "gallery", id: item.id, crop: DEFAULT_CROP });
  }

  function updateActiveCrop(partial: Partial<PortraitCrop>) {
    if (!portrait) return;
    onChange({
      ...portrait,
      crop: {
        ...currentCrop,
        ...partial,
      },
    });
  }

  function handleFilePicked(file: File | undefined) {
    if (!file) return;
    setError(null);
    setStatus(null);
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Envie apenas imagens PNG, JPEG ou WebP.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError("A imagem deve ter no máximo 4 MB.");
      return;
    }
    if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    setPendingFile(file);
    setPendingPreviewUrl(URL.createObjectURL(file));
    setUploadCrop(DEFAULT_CROP);
  }

  async function confirmUpload() {
    if (!pendingFile || busy) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const { blob, dataUrl } = await compressFileToWebpBlob(pendingFile, uploadCrop, 512);
      try {
        const uploaded = await uploadPortraitBlob(blob, "portrait.webp");
        onChange(uploaded.portrait);
        setStatus(
          uploaded.localFallback
            ? "Retrato recortado e pronto (modo local compacto)."
            : "Retrato enviado com sucesso para o servidor!",
        );
      } catch (err) {
        if (allowLocalGuestFallback) {
          onChange({ kind: "token-snapshot", dataUrl });
          setStatus("Retrato salvo localmente para esta partida.");
        } else {
          throw err;
        }
      }
      if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
      setPendingFile(null);
      setPendingPreviewUrl(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao processar o retrato.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCapture3D() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      let dataUrl: string | null = null;
      if (onCapture3D) {
        dataUrl = await onCapture3D();
      } else {
        const canvas = document.querySelector<HTMLCanvasElement>(
          'canvas[data-hero-stage-canvas="true"], canvas[aria-label="Miniatura 3D"]',
        );
        if (canvas && canvas.width > 0 && canvas.height > 0) {
          const out = document.createElement("canvas");
          out.width = 512;
          out.height = 512;
          const ctx = out.getContext("2d");
          if (ctx) {
            const side = Math.min(canvas.width, canvas.height);
            const sx = (canvas.width - side) / 2;
            const sy = Math.max(0, (canvas.height - side) * 0.28);
            ctx.fillStyle = "#171210";
            ctx.fillRect(0, 0, 512, 512);
            ctx.drawImage(canvas, sx, sy, side, side, 0, 0, 512, 512);
            dataUrl = out.toDataURL("image/webp", 0.86);
          }
        }
      }
      if (!dataUrl) {
        setError(
          "Abra o palco da Miniatura 3D (à direita) e aguarde carregar para capturar a foto 3D.",
        );
        return;
      }
      onChange({ kind: "token-snapshot", dataUrl, crop: DEFAULT_CROP });
      setStatus("Foto da Miniatura 3D capturada! Ajuste o zoom abaixo se desejar.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível capturar a miniatura 3D.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      {/* Cabeçalho com prévia dupla (Ficha + Avatar Circular) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3a2a1c] bg-[#18110c] p-3">
        <div className="flex items-center gap-3">
          <CharacterAvatar
            name={name || "Herói"}
            portrait={portrait}
            characterId={characterId}
            tokenId={tokenId}
            size="lg"
            shape="rounded"
            framed
          />
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CharacterAvatar
                name={name || "Herói"}
                portrait={portrait}
                characterId={characterId}
                tokenId={tokenId}
                size="xs"
                shape="circle"
                framed
              />
              <span className="text-xs font-semibold text-[#f3e6d0]">
                {selectedGallery?.label ??
                  (portrait?.kind === "upload"
                    ? "Retrato enviado"
                    : portrait?.kind === "token-snapshot"
                      ? "Captura da Miniatura 3D"
                      : "Retrato padrão da miniatura")}
              </span>
            </div>
            <p className="text-[11px] text-[#b9a48a]">
              Aparece na Ficha, Lista de Heróis, Campanha e Iniciativa.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {selectedGallery && onApplySuggestedAppearance && (
                <button
                  type="button"
                  onClick={() => onApplySuggestedAppearance(selectedGallery.suggestedAppearance)}
                  className="rounded-full border border-[#d4a054]/45 bg-[#2a1c14] px-2.5 py-0.5 text-[11px] text-[#efc383] hover:border-[#d4a054]"
                >
                  Combinar olhos, cabelo e pele
                </button>
              )}
              {portrait && (
                <button
                  type="button"
                  onClick={() => onChange(undefined)}
                  className="rounded-full border border-[#3a2a1c] px-2.5 py-0.5 text-[11px] text-[#b9a48a] hover:border-[#c45c26] hover:text-[#f3e6d0]"
                >
                  Limpar retrato
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Abas de fonte do Retrato */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Origem do retrato">
        {(
          [
            ["gallery", `Galeria DVinte (${PORTRAIT_GALLERY.length})`],
            ["upload", "Enviar imagem"],
            ["snapshot", "Foto da Miniatura 3D"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              setTab(id);
              setError(null);
            }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              tab === id
                ? "bg-[#c45c26] text-white"
                : "border border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]/60"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "gallery" && (
        <div className="grid gap-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <input
              id="portrait-gallery-search"
              name="portraitGallerySearch"
              type="search"
              aria-label="Buscar retrato na galeria"
              placeholder="Buscar por arquétipo, barba, elfo, mago..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-xs text-[#f3e6d0] placeholder:text-[#705e4d] focus:border-[#c45c26] focus:outline-none"
            />
            <select
              id="portrait-gallery-race"
              name="portraitGalleryRace"
              aria-label="Filtrar galeria por raça"
              value={raceFilter}
              onChange={(e) => setRaceFilter(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
            >
              <option value="">Todas as raças</option>
              {RACES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <select
              id="portrait-gallery-gender"
              name="portraitGalleryGender"
              aria-label="Filtrar galeria por apresentação"
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
            >
              <option value="">Todos os gêneros</option>
              <option value="male">Masculino</option>
              <option value="female">Feminino</option>
            </select>
          </div>

          <div className="max-h-[28rem] overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {filteredGallery.map((item, idx) => {
                const selected = portrait?.kind === "gallery" && portrait.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => selectGalleryItem(item)}
                    className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition ${
                      selected
                        ? "border-[#f0c36a] ring-2 ring-[#c45c26]/70"
                        : "border-[#3a2a1c] hover:border-[#d4a054]/70"
                    }`}
                  >
                    <div className="relative aspect-square w-full overflow-hidden bg-[#140f0c]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.url}
                        alt={item.label}
                        loading="lazy"
                        className="h-full w-full object-cover object-top transition duration-200 group-hover:scale-105"
                      />
                    </div>
                    {idx < 2 && !raceFilter && !genderFilter && !query && (
                      <span className="absolute left-1.5 top-1.5 rounded-full bg-[#140f0c]/85 px-1.5 py-0.5 text-[9px] font-semibold text-[#f0c36a] backdrop-blur-xs">
                        Sugerido
                      </span>
                    )}
                    {selected && (
                      <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#c45c26] text-[11px] font-bold text-white shadow">
                        ✓
                      </span>
                    )}
                    <div className="w-full bg-gradient-to-t from-[#120c08] via-[#1a120e] to-[#1a120e]/90 px-2 py-1.5">
                      <p className="truncate text-[11px] font-medium text-[#f3e6d0]">{item.label}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          {filteredGallery.length === 0 && (
            <p className="text-xs text-[#b9a48a]">
              Nenhum retrato encontrado com esses filtros.
            </p>
          )}
        </div>
      )}

      {tab === "upload" && (
        <div className="grid gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => handleFilePicked(e.target.files?.[0])}
          />
          {!pendingPreviewUrl ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#5c432b] bg-[#1a120e] px-4 py-6 text-center">
              <p className="text-sm font-medium text-[#f3e6d0]">
                Envie sua própria ilustração de personagem
              </p>
              <p className="text-xs text-[#b9a48a]">
                PNG, JPEG ou WebP até 4 MB. Recorte e ajuste o zoom antes de confirmar.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-1 rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c]"
              >
                Escolher imagem
              </button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
              <div className="flex flex-col items-center gap-2">
                <div className="h-36 w-36 overflow-hidden rounded-2xl border-2 border-[#d4a054]/70 bg-[#1a120e]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={pendingPreviewUrl}
                    alt="Prévia do recorte"
                    className="h-full w-full object-cover"
                    style={{
                      objectPosition: `${uploadCrop.x}% ${uploadCrop.y}%`,
                      transform: `scale(${uploadCrop.zoom})`,
                      transformOrigin: `${uploadCrop.x}% ${uploadCrop.y}%`,
                    }}
                  />
                </div>
                <div className="flex items-center gap-2 text-[11px] text-[#b9a48a]">
                  <div className="h-9 w-9 overflow-hidden rounded-full border border-[#d4a054]/70">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pendingPreviewUrl}
                      alt="Prévia circular"
                      className="h-full w-full object-cover"
                      style={{
                        objectPosition: `${uploadCrop.x}% ${uploadCrop.y}%`,
                        transform: `scale(${uploadCrop.zoom})`,
                        transformOrigin: `${uploadCrop.x}% ${uploadCrop.y}%`,
                      }}
                    />
                  </div>
                  <span>Avatar na iniciativa</span>
                </div>
              </div>

              <div className="grid content-start gap-2.5 text-xs">
                <label className="grid gap-1 text-[#b9a48a]">
                  Zoom ({uploadCrop.zoom.toFixed(2)}×)
                  <input
                    type="range"
                    min={1}
                    max={2.4}
                    step={0.05}
                    value={uploadCrop.zoom}
                    onChange={(e) =>
                      setUploadCrop((c) => ({ ...c, zoom: Number(e.target.value) }))
                    }
                    className="accent-[#c45c26]"
                  />
                </label>
                <label className="grid gap-1 text-[#b9a48a]">
                  Foco horizontal ({Math.round(uploadCrop.x)}%)
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={uploadCrop.x}
                    onChange={(e) => setUploadCrop((c) => ({ ...c, x: Number(e.target.value) }))}
                    className="accent-[#c45c26]"
                  />
                </label>
                <label className="grid gap-1 text-[#b9a48a]">
                  Foco vertical ({Math.round(uploadCrop.y)}%)
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={uploadCrop.y}
                    onChange={(e) => setUploadCrop((c) => ({ ...c, y: Number(e.target.value) }))}
                    className="accent-[#c45c26]"
                  />
                </label>
                <div className="mt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void confirmUpload()}
                    className="rounded-full bg-[#c45c26] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {busy ? "Enviando..." : "Aplicar retrato recortado"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
                      setPendingFile(null);
                      setPendingPreviewUrl(null);
                    }}
                    className="rounded-full border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "snapshot" && (
        <div className="grid gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4">
          <p className="text-xs leading-5 text-[#b9a48a]">
            Gire a sua <strong className="text-[#f3e6d0]">Miniatura 3D</strong> no palco (ou teste
            uma pose) até encontrar o ângulo perfeito e clique abaixo para gerar um retrato fiel ao
            seu boneco de tabuleiro.
          </p>
          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCapture3D()}
              className="rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-50"
            >
              {busy ? "Capturando..." : "📷 Capturar retrato da Miniatura 3D"}
            </button>
          </div>
        </div>
      )}

      {/* Ajuste fino do retrato já selecionado */}
      {portrait && (
        <div className="grid gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[#d4a054]">Enquadramento do retrato</span>
            <button
              type="button"
              onClick={() => updateActiveCrop(DEFAULT_CROP)}
              className="text-[11px] text-[#b9a48a] hover:text-[#d4a054]"
            >
              Centralizar
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="grid gap-1 text-[11px] text-[#b9a48a]">
              Zoom ({currentCrop.zoom.toFixed(2)}×)
              <input
                id="portrait-crop-zoom"
                name="portraitCropZoom"
                type="range"
                min={1}
                max={2.2}
                step={0.05}
                value={currentCrop.zoom}
                onChange={(e) => updateActiveCrop({ zoom: Number(e.target.value) })}
                className="accent-[#c45c26]"
              />
            </label>
            <label className="grid gap-1 text-[11px] text-[#b9a48a]">
              Horizontal ({Math.round(currentCrop.x)}%)
              <input
                id="portrait-crop-x"
                name="portraitCropX"
                type="range"
                min={0}
                max={100}
                step={1}
                value={currentCrop.x}
                onChange={(e) => updateActiveCrop({ x: Number(e.target.value) })}
                className="accent-[#c45c26]"
              />
            </label>
            <label className="grid gap-1 text-[11px] text-[#b9a48a]">
              Vertical ({Math.round(currentCrop.y)}%)
              <input
                id="portrait-crop-y"
                name="portraitCropY"
                type="range"
                min={0}
                max={100}
                step={1}
                value={currentCrop.y}
                onChange={(e) => updateActiveCrop({ y: Number(e.target.value) })}
                className="accent-[#c45c26]"
              />
            </label>
          </div>
        </div>
      )}

      {status && (
        <p role="status" className="text-xs text-[#efc383]">
          {status}
        </p>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
