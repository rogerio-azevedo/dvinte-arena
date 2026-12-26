# Trilhas Musicais Dinâmicas — Proveniência e Auditoria

**Status:** Composição original de demonstração gerada para o DVinte em 26/12/2026 (ferramenta externa *Sound* indisponível neste ambiente). **Aprovação auditiva das três trilhas e autorização de publicação de Rogério em 26/12/2026.** A incorporação local ainda não atesta Ready de produção.

- **Licença / Propriedade:** Composição instrumental 100% original criada especificamente para o DVinte (`CC0-1.0 / DVinte Original Demo`), sem samples de terceiros, sem soundfonts proprietários e sem referência ou aproximação a trilhas comerciais/protegidas.
- **Método de produção:** Síntese física/acústica offline determinística (`scripts/audio/generate-demo-music.ts`) a 48 kHz estéreo, reverb algorítmico de salão, recorte de médios (-2,8 dB em 2,65 kHz) para não mascarar dados/FX/narração, wraparound contínuo da cauda para emenda suave de loop e normalização linear para mesma sonoridade percebida (**-18,0 LUFS**).
- **Formatos web:** OGG Opus (80 kbps, 48 kHz estéreo) + fallback MP3 LAME (112 kbps, 48 kHz estéreo).

## Marcha da Estrada Verde (`combat-common`)

- **Contexto:** Combate comum (floresta / estrada / neutro)
- **Descrição:** Composição original em Ré Dórico (96 BPM): alaúde dedilhado, bordão de cordas graves, flauta de madeira e percussão leve de moldura.
- **Duração / Andamento / Tom:** 40.0 s · 96 BPM · D Dorian
- **Sonoridade / Emenda:** -18.00 LUFS · Pico -5.30 dBFS · Δ emenda 0
- **OGG Opus:** `/audio/music/combat-common.ogg` (503.4 KB, SHA-256 `3c2849da04463b18a126792d030d24a354784b228d5bd3b5b469a20016c0b927`)
- **MP3 Fallback:** `/audio/music/combat-common.mp3` (547.7 KB, SHA-256 `3e6a1e2e0c8eaaa5a73e92325e4e07cc4513011e61171d0e81937ad5a172b403`)
- **Proveniência:** Composição original de demonstração DVinte (CC0-1.0 / uso interno DVinte, zero samples de terceiros).

## Ecos sob a Pedra (`combat-dungeon`)

- **Contexto:** Masmorra / cripta / tensão subterrânea
- **Descrição:** Composição original em Mi Frígio (80 BPM): cordas graves sustentadas, harpa esparsa em eco, flauta grave velada, tambor profundo e harmônicos sutis de bronze.
- **Duração / Andamento / Tom:** 48.0 s · 80 BPM · E Phrygian
- **Sonoridade / Emenda:** -18.00 LUFS · Pico -4.70 dBFS · Δ emenda 0
- **OGG Opus:** `/audio/music/combat-dungeon.ogg` (591.9 KB, SHA-256 `4e6a2aa70afe188cf40a15f912681e4fe526649c8129b757269b3dd3350d10b2`)
- **MP3 Fallback:** `/audio/music/combat-dungeon.mp3` (656.9 KB, SHA-256 `4d2af19f784c3268b26a54f8691de0607be25a3df1a7956aa017f51b496b82d7`)
- **Proveniência:** Composição original de demonstração DVinte (CC0-1.0 / uso interno DVinte, zero samples de terceiros).

## O Peso da Coroa Quebrada (`combat-boss`)

- **Contexto:** Chefe / encontro épico
- **Descrição:** Composição original em Dó Menor (120 BPM): ostinato rítmico de cordas, tímpanos de guerra, trompas medievais e contramelodia épica com recorte de médios para preservar dados e narração.
- **Duração / Andamento / Tom:** 48.0 s · 120 BPM · C Minor
- **Sonoridade / Emenda:** -18.00 LUFS · Pico -6.50 dBFS · Δ emenda 0
- **OGG Opus:** `/audio/music/combat-boss.ogg` (609.1 KB, SHA-256 `0835ce1ed6038cb7b6f390eca3d2b6cbd160f8be91637ec3d5e7c0974a9a9cbc`)
- **MP3 Fallback:** `/audio/music/combat-boss.mp3` (656.9 KB, SHA-256 `5265662992454a4cdf8a12918623e1a12f3c9a9b769dd5203868936980cba2d2`)
- **Proveniência:** Composição original de demonstração DVinte (CC0-1.0 / uso interno DVinte, zero samples de terceiros).


## Auditoria independente dos arquivos web (26/12/2026)

Os seis SHA-256, tamanhos e decodificações conferem. PCM decodificado tem exatamente 40/48/48 s a 48 kHz estéreo; OGG −18,1/−18,0/−18,0 LUFS e MP3 −18,5/−18,4/−18,4 LUFS. A diferença máxima entre último e primeiro sample após codec foi 0,008–0,015 FS (a emenda zero da documentação refere-se ao master, não ao codec). A 12%, essa diferença é atenuada pelo mixer; os originais aprovados não foram reprocessados. Fallback e WebAudio foram testados separadamente.
