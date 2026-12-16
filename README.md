# Robour

Vitrine de peças funcionais em impressão 3D. A compra acontece no Mercado Livre.

- `build.mjs`: gera o site em `dist/`, uma página HTML pronta por produto
- `src/admin/`: painel (login Google, só a conta autorizada nas regras do banco)
- `src/assets/`: estilo, fonte e o desenho que substitui a foto
- `data/exemplos.json`: produtos mostrados enquanto não há cadastro
- `site.config.json`: endereço do site e identificação do Firebase (dados públicos)
- `firestore.rules`: modelo das regras do banco

## Rodar

    SO_EXEMPLOS=1 node build.mjs   # com os exemplos
    node build.mjs                 # com os produtos do banco

Precisa só do Node 22. O GitHub publica a cada envio e cerca de duas vezes por hora (`.github/workflows/publicar.yml`).

## Trocar de endereço

Mude `url` em `site.config.json` e autorize o novo domínio em Firebase > Authentication > Configurações.
