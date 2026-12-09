<div align="center">

<img src="client/public/logo-preu-lulu.svg" alt="PreuLulu" width="150" />

### Mesa multiplayer de joguinhos colaborativos no navegador

<p>
  <img src="https://img.shields.io/badge/React-19-18181B?style=flat-square&logo=react&logoColor=FAFAFA" alt="React 19" />
  <img src="https://img.shields.io/badge/Three.js-R3F-18181B?style=flat-square&logo=threedotjs&logoColor=FAFAFA" alt="Three.js" />
  <img src="https://img.shields.io/badge/TypeScript-5-18181B?style=flat-square&logo=typescript&logoColor=FAFAFA" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Node.js-22-18181B?style=flat-square&logo=nodedotjs&logoColor=FAFAFA" alt="Node.js" />
  <img src="https://img.shields.io/badge/Socket.IO-Realtime-18181B?style=flat-square&logo=socketdotio&logoColor=FAFAFA" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/SQLite-Built--in-18181B?style=flat-square&logo=sqlite&logoColor=FAFAFA" alt="SQLite" />
</p>

<img src="images/readme-banner.jpg" alt="PreuLulu 3D Tabletop Studio" width="100%" />

</div>

---

## Sobre o projeto

**PreuLulu** é um espaço 3D para reunir amigos em volta de uma mesa virtual e jogar juntos em tempo real direto pelo navegador — no PC ou no celular.

A ideia é evoluir para uma coleção de joguinhos cooperativos de mesa.

---

## O que já tem pronto

* **Quebra-Cabeça 3D Multiplayer**
  * Envie qualquer imagem (ou cole com `Ctrl + V`) com cálculo automático de mínimo e máximo de peças pela resolução e proporção da foto.
  * **Aprovação da sala** antes de iniciar a partida e botão de **Nova imagem** sem precisar trocar de sala.
  * Peças extrudadas em 3D que **grudam em bloco** fora do tabuleiro, contorno colorido ao segurar, encaixe justo, som sintético, prévia opcional, cronômetro e fusão limpa da imagem ao chegar em `100%`.
* **Salas com salvamento automático**
  * Crie salas com nome personalizado, convide por **código de 5 dígitos** ou link direto e retome partidas inacabadas em **Salas salvas**.
* **Bolinha 3D customizável e social**
  * Estúdio 3D em tela cheia para escolher a cor e **pintar direto na sua bolinha**.
  * Movimentação pelo mapa com `WASD` (PC) ou **analógico virtual** (celular em pé e deitado), com a bolinha andando de frente.
  * Chat em tempo real com notificações laterais e **balão de fala acima da cabeça** por 10 segundos.

---

## Tecnologias

| Camada | Stack |
| --- | --- |
| **Frontend & 3D** | React 19, TypeScript, Vite, Three.js (`@react-three/fiber` + `@react-three/drei`), Lucide Icons |
| **Backend & Tempo Real** | Node.js 22, Express 5, Socket.IO |
| **Persistência** | SQLite nativo (`node:sqlite`) + armazenamento local de imagens |

---

## Como rodar localmente

> Requisito: **Node.js 22+**

```bash
# 1. Instalar dependências (raiz, servidor e cliente)
npm run install:all

# 2. Rodar API + Frontend em modo desenvolvimento
npm run dev
```

Depois abra `http://localhost:5173` no navegador.

---

## Estrutura

```text
preu-lulu/
├── client/          # Interface React + cena 3D (Three.js / R3F)
├── server/          # API Express, Socket.IO e banco SQLite
├── images/          # Identidade visual e banner do projeto
└── docs/            # Referências do projeto
```
