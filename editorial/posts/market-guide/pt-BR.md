---
title: Ensine algo novo ao Coo
summary: Extensões da comunidade estão aqui; a sua também pode brilhar.
---

O mercado de extensões do Cortico reúne as extensões do Cortico publicadas no npm: os Worlds levam o Coo para apps de conversa, jogos e transmissões ao vivo, e os provedores deixam o Coo usar outros modelos. O mercado sincroniza a cada meia hora; é só instalar.

## De onde vem o conteúdo da página Descobrir

- Publicações: apresentações e eventos enviados pelos autores das extensões. Cada uma ganha um cartão em «Acontecendo agora» que abre o texto completo, e fica 30 dias por padrão.
- O destaque: diga no seu pull request que quer entrar no destaque; após a revisão editorial, a publicação entra no carrossel no topo de Descobrir. O destaque mostra a sua capa por padrão; se quiser movimento, envie um vídeo em loop sem som de até 8 segundos e ele passa no lugar da capa. O que está no destaque não aparece mais em «Acontecendo agora».
- Coleções: conjuntos de extensões escolhidos pela equipe editorial.
- Rankings e prateleiras como «Em alta»: ordenados automaticamente por downloads, avaliações e data de lançamento.

![Enviar uma publicação é adicionar uma pasta ao repositório do índice e abrir um pull request](images/coo-submit.webp)

## Como enviar uma publicação

1. **Prepare**: uma capa de 1920×1080 (WebP, até 250 KB) e o texto em chinês e em inglês em Markdown; se quiser, algumas imagens.
2. **Envie**: crie uma pasta em editorial/posts/ no repositório cortico-extensions, use o _template como base e abra um pull request.
3. **Revisão**: uma verificação automática confere formato e tamanhos, e a equipe editorial lê o conteúdo e os links externos; após o merge, a publicação entra no ar na sincronização seguinte, em geral em cerca de meia hora.
4. **Renovação**: você pode definir o início e o fim; se não definir, fica 30 dias a partir do merge, que também é o máximo. Para uma publicação de menos de 30 dias, uma issue te avisa 7 dias antes do fim: responda com a nova data.

## Regras de envio

- Uma publicação por pull request, mexendo só na sua própria pasta. A extensão apresentada já precisa estar no mercado; uma publicação sem extensão também precisa tratar de Cortico e Coopanion e vem com um avatar do autor.
- Cada extensão pode ter ao mesmo tempo no máximo um destaque e uma publicação. Quando uma sai do ar, a próxima do mesmo tipo espera 14 dias, e em qualquer período de 60 dias a soma é de no máximo 30 dias.
- Capturas e vídeos mostram a extensão funcionando de verdade, e o material é seu ou tem autorização.
- Nada de preços, promoções, anúncios ou chamadas para outras plataformas (números de grupo, redes sociais, QR codes), não fale mal de outras extensões ou autores e não se apresente como «oficial» ou «certificado».
- Links externos só em https, apontando para o repositório, a documentação, o changelog ou a página de feedback da extensão, ou para as regras de um evento. Sites de download, serviços de compartilhamento de arquivos, links encurtados e páginas que exigem login não são aceitos.
- Publicações que violam as regras não recebem merge, e as que já estão no ar podem ser retiradas a qualquer momento.

## Dicas para uma boa publicação

- O título fica sobre o canto inferior esquerdo da capa: deixe o assunto no centro ou à direita.
- Diga na primeira frase o que a extensão permite o Coo fazer.
- Mostre a extensão em uso real, não telas cheias de texto.
- Para um evento, coloque datas, como participar e prêmios numa tabela.

Formato, tamanhos e regras de revisão estão no [guia de envio](https://github.com/Pal-AI-Lab/cortico-extensions/blob/main/editorial/README.en.md).
