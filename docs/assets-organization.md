# Organização dos assets

A aplicação carrega assets de **public/**. Os diretórios **assets/** contêm originais editáveis, metadados e testes; não são servidos diretamente. Não altere a cópia pública sem validar seu correspondente no catálogo.

## Miniaturas

- Catálogo dos sete monstros: [assets/monsters](../assets/monsters/README.md). Os GLBs correspondem, byte a byte, a public/minis/tokens/monsters/.
- Os modelos alternativos de dragão têm fontes e testes em assets/dragao-codex/ e assets/dragao-opus/. Seus GLBs públicos são dragao-codex.glb e dragao-opus.glb. O modelo padrão da arena permanece separado.
- Os arquivos de licença KayKit (CC0) ficam junto aos três pacotes em public/minis/. Preservar os créditos e os arquivos de licença.

## Campanha Valdória

| Origem editável/final | Arquivo público | SHA-256 |
| --- | --- | --- |
| assets/campaign/valedoria/prologue-narrated-captioned-v3.mp4 | public/campaign/valedoria/prologue.mp4 | `a35c42f486091468142872b0c8eca9c95326224b567db97699e193aea3c231c7` |
| assets/campaign/valedoria/ch01-narrated-captioned-v3.mp4 | public/campaign/valedoria/ch01-intro.mp4 | `64c2401ed7ad65e801260784fffb8cb1b3f2653d9c653ffc4a9390f4409fe79d` |
| assets/campaign/valedoria/cover.webp | public/campaign/valedoria/cover.webp | `48bf6f154198a71e7ee0401cceb45d212fb9576debea4f9cf3ea5556b632c709` |
| assets/campaign/valedoria/ch01-poster.webp | public/campaign/valedoria/ch01-poster.webp | `02386b86aa1e43ac453eade5d54f743d1ece3f6e9d31e6f22d9e47150c2b9f93` |

A versão pública usa os vídeos finais legendados V3. Os arquivos ASS/SRT/VTT e as locuções finais M4A ficaram no catálogo para ajustes futuros. Artes de referência adicionais ficam no mesmo diretório.

Rascunhos, animatics, exportações intermediárias, testes de voz e documentos narrativos de desenvolvimento permanecem como originais locais (não publicados). Existem cópias verificadas por SHA-256 na pasta irmã dvinte-asset-archive; o manifesto privado é valedoria/backup-manifest.json. Não excluir esses originais por meio de limpezas automáticas.

## Reprodutibilidade

O package-lock.json versionado permanece o lockfile de instalação. O pnpm-lock.yaml local preexistente foi preservado sem publicá-lo.
