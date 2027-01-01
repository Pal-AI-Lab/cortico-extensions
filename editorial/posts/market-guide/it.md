---
title: Insegna a Coo qualcosa di nuovo
summary: Le estensioni della community: anche la tua può finire qui.
---

Il mercato delle estensioni Cortico raccoglie le estensioni Cortico pubblicate su npm: i World portano Coo nelle app di chat, nei giochi e nelle dirette, e i fornitori permettono a Coo di usare altri modelli. Il mercato si sincronizza ogni mezz’ora; basta installare.

## Da dove arrivano i contenuti di Scopri

- Articoli: presentazioni ed eventi inviati dagli autori delle estensioni. Ognuno ha una scheda in «Sta succedendo» che apre l’articolo completo, e resta visibile 30 giorni come impostazione predefinita.
- La vetrina: scrivi nella pull request che vuoi andare in vetrina; dopo la revisione editoriale l’articolo entra nel carosello in cima a Scopri. La vetrina mostra la tua copertina come impostazione predefinita; se la vuoi animata, invia un video muto in loop di massimo 8 secondi e al suo posto partirà il video. Gli articoli in vetrina non compaiono più in «Sta succedendo».
- Raccolte: gruppi di estensioni scelti dalla redazione.
- Classifiche e scaffali come «In crescita»: ordinati automaticamente per download, valutazioni e data di pubblicazione.

![Proporre un articolo significa aggiungere una cartella al repository dell’indice e aprire una pull request](images/coo-submit.webp)

## Come proporre un articolo

1. **Prepara**: una copertina 1920×1080 (WebP, al massimo 250 KB) e il testo in cinese e in inglese in Markdown; puoi aggiungere qualche immagine.
2. **Invia**: crea una cartella in editorial/posts/ nel repository cortico-extensions, parti da _template e apri una pull request.
3. **Revisione**: un controllo automatico verifica formato e dimensioni, la redazione legge il contenuto e i link esterni; dopo il merge l’articolo va online alla sincronizzazione successiva, di solito entro mezz’ora.
4. **Rinnovo**: puoi decidere tu inizio e fine; altrimenti resta 30 giorni dal merge, che è anche il massimo. Per un articolo di meno di 30 giorni, 7 giorni prima della fine un’issue ti avvisa: rispondi con la nuova data.

## Regole per gli articoli

- Un articolo per pull request, modificando solo la tua cartella. L’estensione presentata deve essere già nel mercato; un articolo senza estensione deve comunque riguardare Cortico e Coopanion e include un avatar dell’autore.
- Ogni estensione può avere al massimo una vetrina e un articolo in contemporanea. Quando uno viene tolto, il successivo dello stesso tipo aspetta 14 giorni, e in qualsiasi periodo di 60 giorni il totale è al massimo 30 giorni.
- Screenshot e video mostrano l’estensione davvero in funzione, e il materiale è tuo o usato con autorizzazione.
- Niente prezzi, promozioni, pubblicità o inviti verso altre piattaforme (numeri di gruppo, account social, codici QR), niente critiche ad altre estensioni o autori, e non spacciarti per «ufficiale» o «certificato».
- I link esterni solo in https, verso il repository, la documentazione, il changelog o la pagina di feedback dell’estensione, oppure verso il regolamento di un evento. Siti di download, servizi di condivisione file, link accorciati e pagine che richiedono l’accesso non sono accettati.
- Gli articoli che violano le regole non vengono uniti, e quelli già pubblicati possono essere tolti in qualsiasi momento.

## Consigli per un bell’articolo

- Il titolo copre l’angolo in basso a sinistra della copertina: metti il soggetto al centro o a destra.
- Spiega nella prima frase cosa permette di fare a Coo l’estensione.
- Mostra l’estensione in uso reale invece di schermate piene di testo.
- Per un evento, metti date, modalità di partecipazione e premi in una tabella.

Formato, dimensioni e regole di revisione sono nella [guida all’invio](https://github.com/Pal-AI-Lab/cortico-extensions/blob/main/editorial/README.en.md).
