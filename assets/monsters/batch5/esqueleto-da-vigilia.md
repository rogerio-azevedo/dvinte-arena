# Esqueleto da Vigília
Modelo low-poly original de fantasia para DVinte. Geometria, rig articulado por nós, materiais e animações escritos do zero em build.mjs; KayKit Skeletons 1.1 FREE é referência estética (Kay Lousberg, CC0), sem copiar malhas, texturas ou clipes deste pacote. A autoria/termos do projeto aplicam-se a esta arte. Sem gore.
- Ficha existente: human-warrior-skeleton (porte Médio / 1x1; cimitarra, garras, escudo pesado); não há alteração de regras.
- GLB autocontido. +Z frente. 1.44 u no modelo. Normalizar para ~1.0 u visual no tabuleiro.
- Idle 2s; Walk 1s; Attack 1s (cimitarra); Claw 1s (garra esquerda, com escudo no antebraço); Hit .48s; Death 1.22s. Contato aos 420ms para Attack/Claw. Sem deslocamento acumulado: bote visual retorna ao centro.
- Rebuild: THREE_ROOT=/caminho/para/node_modules/three node build.mjs. O script valida com GLTFLoader / AnimationMixer o movimento independente dos membros, reação, queda e retorno do golpe.
