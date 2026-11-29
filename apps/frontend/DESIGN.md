---
name: Saúde Brasil 360
description: Painel da APS municipal sobre a cópia local do PEC — indicadores, listas nominais, visitas e relatórios.
colors:
  institutional-blue: "#183EFF"
  institutional-blue-hover: "#1433D6"
  ribbon-green: "#00D000"
  ribbon-yellow: "#FFD000"
  ribbon-red: "#FF0000"
  status-green: "#44B549"
  status-yellow: "#FDCE07"
  status-red: "#EC1E24"
  status-green-text: "#1F7A24"
  status-yellow-text: "#8A6200"
  destructive: "#C8181D"
  deep-blue: "#415AA7"
  ink: "#231F20"
  page: "#F7F9FC"
  surface: "#FFFFFF"
  wash-blue: "#EEF2FF"
  muted-surface: "#F1F5F9"
  muted-ink: "#475569"
  hairline: "#E2E8F0"
  field-line: "#CBD5E1"
  night-page: "#0F172A"
  night-surface: "#1E293B"
  night-ink: "#F8FAFC"
  night-status-green-text: "#7FD683"
  night-status-yellow-text: "#FDCE07"
  night-destructive-text: "#FF8A8D"
typography:
  headline:
    fontFamily: "Open Sans Variable, Open Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Open Sans Variable, Open Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "Open Sans Variable, Open Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Open Sans Variable, Open Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
  nav:
    fontFamily: "Open Sans Variable, Open Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: "1.25rem"
  metric:
    fontFamily: "Open Sans Variable, Open Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.1
    fontFeature: "\"tnum\" 1"
rounded:
  sm: "8px"
  md: "10px"
  lg: "12px"
  xl: "16px"
  pill: "999px"
spacing:
  gutter-phone: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
  stack: "16px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.institutional-blue}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "8px 16px"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "8px 16px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "16px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "8px 10px"
  chip-status:
    backgroundColor: "{colors.wash-blue}"
    textColor: "{colors.institutional-blue}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
  nav-item-active:
    backgroundColor: "{colors.wash-blue}"
    textColor: "{colors.institutional-blue}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
---

# Design System: Saúde Brasil 360

## Overview

**Creative North Star: "Sala de Situação"**

O Saúde Brasil 360 é a sala de situação em saúde da APS municipal levada para cada tela: dados densos e legíveis, alertas que dizem o que fazer e cor reservada a duas funções — identidade e situação. A equipe olha para decidir e agir na mesma semana, na UBS, no território pelo celular e na reunião com o painel projetado. Nada compete com o número e com a lista de quem precisa de atenção.

A identidade oficial (logo Saúde Brasil 360, faixa nas quatro cores, azul institucional e Open Sans) é obrigatória e não muda. Ela aparece com precisão, não com volume: a faixa marca o topo de páginas e painéis; o azul marca ação, foco e seleção; verde, amarelo e vermelho marcam situação — sempre com ícone e palavra junto. Superfícies são planas, com borda fina; a sombra fica para o que realmente flutua sobre a página.

Rejeitado de forma explícita: gradientes roxos e índigo, texto em gradiente, barras coloridas num lado de cartões arredondados, cartões dentro de cartões e cor de situação usada como decoração.

**Key Characteristics:**
- Densidade de sala de situação: tabelas e números com algarismos tabulares, cabeçalhos curtos.
- Cor com função: azul para ação, verde/amarelo/vermelho para situação, faixa SB360 para identidade.
- Superfícies planas com borda de 1px; sombra só em camadas.
- Uma família, Open Sans, em pesos com degraus claros.
- Celular e desktop com o mesmo conteúdo, sem esconder funções.

## Colors

Paleta institucional com um azul de ação e três cores de situação herdadas da faixa oficial, sobre neutros frios e claros.

### Primary
- **Azul Institucional** (`institutional-blue`): botão principal, links, foco, item de menu ativo, números de destaque e a doca da Deda. É o único azul de ação; no hover escurece para `institutional-blue-hover` (#1433D6, token `--primary-hover`).

### Secondary
- **Verde Situação** (`status-green`): situação atendida, em dia, ativo. Texto sobre fundo claro usa `status-green-text` (#1F7A24, token `--status-ok-text`; #7FD683 no tema escuro).
- **Amarelo Situação** (`status-yellow`): pendente, atenção, dados defasados. Texto usa `status-yellow-text` (#8A6200, token `--status-warn-text`; #FDCE07 no tema escuro) ou #5C4300.
- **Vermelho Situação** (`status-red`): ausente, erro, inativo, ação destrutiva. Fundo de ação destrutiva e texto de erro usam `destructive` (#C8181D, tokens `--destructive` e `--destructive-text`; texto #FF8A8D no tema escuro), que passa AA com texto branco; #EC1E24 fica para marcadores e gráficos.

### Tertiary
- **Faixa SB360** (`ribbon-green`, `institutional-blue`, `ribbon-yellow`, `ribbon-red`): só a faixa de quatro cores no topo de páginas, painéis e da doca da Deda, e o anel do emblema da Deda. Nunca como fundo de bloco ou de texto.
- **Azul Profundo** (`deep-blue`): barra de edição do modo Correções da Deda e quinta série de gráficos.

### Neutral
- **Tinta** (`ink`): texto principal.
- **Página** (`page`) e **Superfície** (`surface`): fundo da aplicação e de cartões, tabelas e diálogos.
- **Lavado Azul** (`wash-blue`): item selecionado, chip informativo, fundo de ícone.
- **Superfície Muda** (`muted-surface`) e **Tinta Muda** (`muted-ink`): faixas de tabela, texto secundário.
- **Fio** (`hairline`) e **Linha de Campo** (`field-line`): bordas de superfície e de campos.
- **Noite** (`night-page`, `night-surface`, `night-ink`): tema escuro, que mantém o mesmo azul e as mesmas cores de situação.

### Named Rules
**The Status Needs Words Rule.** Cor de situação nunca aparece sozinha: sempre com ícone (lucide) e palavra — "Atendido", "Pendente", "Ausente", "Defasado".

**The One Action Blue Rule.** Só o Azul Institucional indica ação e seleção. Nada de roxo, índigo ou violeta, em fundo, borda ou gradiente.

## Typography

**Body Font:** Open Sans Variable (com Open Sans e a sans do sistema como fallback), empacotada no build, pesos 300 a 800.

**Character:** uma família humanista e legível em tela pequena e projetada; a hierarquia vem de peso e tamanho, não de outra fonte.

### Hierarchy
- **Headline** (700, 1.875rem no desktop e 1.5rem no celular, 1.2): título da página.
- **Title** (600, 1.125rem, 1.35): título de seção, cartão e diálogo.
- **Body** (400, 0.875rem, 1.5): texto de interface e células de tabela; parágrafos longos em até 75ch.
- **Label** (600, 0.75rem, 1.3): rótulos de filtro, cabeçalhos de seção em caixa alta com espaçamento leve.
- **Nav** (500, ativo 600, 0.8125rem, 1.25rem): títulos e subitens do menu lateral, sempre numa linha só na largura de 256px.
- **Metric** (700, 1.5rem, algarismos tabulares): contadores e resultados de indicador.

### Named Rules
**The Tabular Numbers Rule.** Todo número em tabela, contador ou resultado usa algarismos tabulares (`tabular-nums`).

## Layout

Aplicação com barra lateral fixa no desktop (256px, recolhível para 80px) e cabeçalho fixo com a faixa SB360; no celular, menu em gaveta e cabeçalho compacto. A doca da Deda empurra a página pela direita (largura em `--deda-dock-w`) em vez de cobri-la; abaixo de 768px ela ocupa a tela.

Margens laterais: 16px no celular, 24px no tablet, 32px no desktop; conteúdo de relatórios até 1600px. Ritmo vertical de 16px entre blocos e 24px entre seções. Filtros (unidade, equipe, competência) ficam no topo de cada tela, em grade que vira coluna única no celular. Tabelas largas rolam na horizontal dentro do próprio contêiner, e detalhes abertos dentro delas ficam presos à largura visível.

**The Nothing Blocks Rule.** Cada bloco carrega e falha sozinho: enquanto um bloco espera, os outros já aparecem e respondem; o esqueleto ocupa a geometria final do bloco, nunca a tela inteira.

## Elevation & Depth

Plano por padrão. Profundidade vem de tom (página `page`, superfície `surface`) e de borda de 1px. Sombra existe só em camadas que flutuam: menus suspensos, popovers, diálogos e a doca da Deda.

### Shadow Vocabulary
- **Camada** (`box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12)`): diálogos, popovers e menus.
- **Botão flutuante** (`box-shadow: 0 6px 18px rgba(15, 23, 42, 0.16)`): botão de canto da Deda.

### Named Rules
**The Flat-By-Default Rule.** Cartões e tabelas não têm sombra em repouso; uma superfície só ganha sombra quando está sobre outra.

## Shapes

Cantos suavemente arredondados (raio base de 12px; 8–10px em campos e botões; pílula para chips e selos). Borda inteira de 1px em toda superfície. Nenhuma barra colorida num lado só de um cartão arredondado: situação vai num marcador, num ícone ou numa borda inteira tingida.

## Components

### Buttons
- **Shape:** cantos de 10px, altura 36px (32px no tamanho pequeno).
- **Primary:** fundo Azul Institucional, texto branco.
- **Outline:** superfície branca, borda `field-line`, texto `ink`.
- **Hover / Focus:** escurece o fundo (#1433D6 no primário); foco com anel azul visível.
- **Destructive:** vermelho situação, sempre com confirmação.

### Chips
- **Style:** pílula com fundo tingido da cor de situação, texto na versão escura da mesma cor e ícone à esquerda.
- **State:** atendido, pendente, ausente, defasado, prioritário.

### Cards / Containers
- **Corner Style:** 12px.
- **Background:** superfície branca (noite: `night-surface`).
- **Shadow Strategy:** nenhuma em repouso (ver Elevation & Depth).
- **Border:** 1px `hairline`.
- **Internal Padding:** 12–16px.

### Inputs / Fields
- **Style:** borda 1px `field-line`, fundo branco, cantos de 10px, altura 36px.
- **Focus:** borda e anel no Azul Institucional.
- **Error / Disabled:** mensagem em vermelho situação abaixo do campo com `role="alert"`; desabilitado com opacidade e cursor padrão.

### Navigation
- **Style:** barra lateral branca com ícones lucide; item ativo com fundo Lavado Azul e texto azul; grupos expansíveis; no celular, gaveta com o mesmo conteúdo.

### Faixa SB360
A faixa de quatro cores (4px no cabeçalho, 6px em telas de acesso) é a assinatura da identidade: topo do cabeçalho da aplicação, do cabeçalho dos relatórios, dos cartões de login e da doca da Deda.

### Deda
Doca lateral com a faixa no topo, emblema de fundo branco e anel nas quatro cores, chips de ação rápida no azul lavado, respostas com links em pílula e metadados "Deda Saúde 1.0".

## Do's and Don'ts

### Do:
- **Do** usar os tokens do `index.css` (`--primary`, `--card`, `--border`, `--muted-foreground`, `--sb360-*`) em vez de hex no componente.
- **Do** mostrar situação com ícone e palavra, além da cor.
- **Do** usar algarismos tabulares em números e tabelas.
- **Do** dar a cada bloco seu próprio estado de carregamento, erro e vazio, com esqueleto na geometria final.
- **Do** manter o mesmo conteúdo e as mesmas ações no celular e no desktop.

### Don't:
- **Don't** usar gradientes roxos, índigo ou violeta, nem texto em gradiente.
- **Don't** colocar barra colorida num lado só de cartão arredondado (`border-t-4`, `border-l-4`).
- **Don't** aninhar cartões nem usar sombra em superfície que não flutua.
- **Don't** trocar a fonte, o logo, a faixa ou o azul institucional.
- **Don't** bloquear a tela inteira com um carregador quando só um bloco espera dados.
