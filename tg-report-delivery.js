(function () {
    'use strict';

    const filenameFor = label => (String(label).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 110) || 'relatorio') + '.pdf';

    function canSend(record) {
        return record?.clienteId && !record.rascunho && _podeGerirRegisto(record) && _licencaValidaTenant();
    }

    function recipientFor(record) {
        if (!canSend(record)) throw Error('Já não tem acesso ao envio deste relatório.');
        const client = dados.clientes?.find(c => c.id === record.clienteId && c.adminId === record.adminId);
        const recipient = String(client?.email || '').trim();
        if (!/^[^\s@,;<>?&#]+@[^\s@,;<>?&#]+\.[^\s@,;<>?&#]+$/.test(recipient)) {
            throw Error('Confirme o endereço de e-mail na ficha deste cliente.');
        }
        return { client, recipient };
    }

    function emailDetails(record, filename) {
        const { client, recipient } = recipientFor(record);
        const greeting = client.nome ? 'Exmo(a). ' + client.nome + ',' : 'Bom dia,';
        const message = greeting + '\r\n\r\nSegue o relatório da intervenção (' + filename + ').\r\n\r\nCom os melhores cumprimentos.';
        return { recipient, message };
    }

    function emailUri(recipient, title, message) {
        const address = encodeURIComponent(recipient).replace('%40', '@');
        return 'mailto:' + address + '?subject=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(message);
    }

    function blobBase64(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(Error('Não foi possível ler o ficheiro para o e-mail.'));
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.readAsDataURL(blob);
        });
    }

    async function draftFile(recipient, title, message, filename, pdf) {
        const subjectParts = [];
        const characters = Array.from(title);
        for (let start = 0; start < characters.length; start += 10) {
            const bytes = new TextEncoder().encode(characters.slice(start, start + 10).join(''));
            subjectParts.push('=?UTF-8?B?' + btoa(String.fromCharCode(...bytes)) + '?=');
        }
        const boundary = 'totalgest_relatorio_pdf';
        const wrap = value => value.match(/.{1,76}/g).join('\r\n');
        const [body, attachment] = await Promise.all([
            blobBase64(new Blob([message], { type: 'text/plain' })),
            blobBase64(pdf)
        ]);
        const mime = [
            'X-Unsent: 1',
            'To: ' + recipient,
            'Subject: ' + subjectParts.join('\r\n '),
            'MIME-Version: 1.0',
            'Content-Type: multipart/mixed; boundary="' + boundary + '"',
            '',
            '--' + boundary,
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
            '',
            wrap(body),
            '--' + boundary,
            'Content-Type: application/pdf; name="' + filename + '"',
            'Content-Disposition: attachment; filename="' + filename + '"',
            'Content-Transfer-Encoding: base64',
            '',
            wrap(attachment),
            '--' + boundary + '--',
            ''
        ].join('\r\n');
        return new Blob([mime], { type: 'message/rfc822' });
    }

    function emailControls(host, record, title, createPdf) {
        const controls = host.document.createElement('div');
        controls.className = 'tg-report-email-controls';
        controls.innerHTML = '<button type="button" class="btn btn-outline" data-prepare-email>Enviar ao cliente</button><p role="status" hidden></p><button type="button" data-share-email hidden>Partilhar PDF por e-mail</button><button type="button" data-download-email hidden>Descarregar e-mail com PDF</button>';
        const prepare = controls.querySelector('[data-prepare-email]');
        const status = controls.querySelector('[role="status"]');
        const share = controls.querySelector('[data-share-email]');
        const fallback = controls.querySelector('[data-download-email]');
        let prepared;
        const show = message => { status.hidden = false; status.textContent = message; };
        prepare.onclick = async () => {
            prepare.disabled = true;
            share.hidden = fallback.hidden = true;
            prepared = undefined;
            show('A preparar o PDF para o cliente…');
            try {
                recipientFor(record);
                const pdf = await createPdf();
                if (!controls.isConnected) return;
                if (!pdf?.blob?.size || !pdf.filename) throw Error('Não foi possível preparar o PDF do relatório.');
                const filename = filenameFor(pdf.filename.replace(/\.pdf$/i, ''));
                const { recipient, message } = emailDetails(record, filename);
                const draft = await draftFile(recipient, title, message, filename, pdf.blob);
                if (!controls.isConnected || recipientFor(record).recipient !== recipient) return;
                prepared = { filename, blob: pdf.blob, draft, recipient };
                const file = new host.File([pdf.blob], filename, {type:'application/pdf'});
                const nav = host.navigator;
                fallback.hidden = false;
                if (nav.share && nav.canShare?.({files:[file]})) {
                    share.hidden = false;
                    show('PDF pronto. Selecione Partilhar PDF por e-mail e escolha a aplicação de e-mail.');
                    if (nav.userActivation?.isActive) await share.onclick();
                } else {
                    fallback.onclick();
                }
            } catch (error) {
                show(error.message || 'Não foi possível preparar o relatório.');
            } finally { prepare.disabled = false; }
        };
        share.onclick = async () => {
            try {
                if (!prepared) return;
                const { recipient, message } = emailDetails(record, prepared.filename);
                if (recipient !== prepared.recipient) throw Error('O endereço mudou. Prepare novamente o e-mail.');
                const file = new host.File([prepared.blob], prepared.filename, {type:'application/pdf'});
                await host.navigator.share({files:[file], title, text:message});
                show('Confirme o destinatário: ' + recipient);
            } catch(error) {
                if (error.name !== 'AbortError') show('Não foi possível partilhar. Pode descarregar o e-mail com PDF.');
            }
        };
        fallback.onclick = () => {
            try {
                if (!prepared) return;
                if (recipientFor(record).recipient !== prepared.recipient) throw Error('O endereço mudou. Prepare novamente o e-mail.');
                download(host, prepared.draft, prepared.filename.replace(/\.pdf$/i, '.eml'));
                show('Abra o e-mail descarregado na sua aplicação de e-mail. O PDF já está anexado.');
            } catch(error) { show(error.message); }
        };
        return controls;
    }

    function download(host, blob, filename) {
        const url = host.URL.createObjectURL(blob);
        const link = host.document.createElement('a');
        link.href = url;
        link.download = filename;
        host.document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => host.URL.revokeObjectURL(url), 60_000);
    }

    async function snapshotPdf(html, title) {
        const snapshot = new DOMParser().parseFromString(html, 'text/html');
        const official = snapshot.querySelector('a[data-native-official-pdf]')?.getAttribute('href');
        if (/^data:application\/pdf(?:;filename=[^;,]*)?;base64,JVBER/i.test(official || '')) {
            return (await fetch(official)).blob();
        }
        if (!window.PDFLib?.PDFDocument || !window.html2canvas) {
            throw Error('O componente de PDF ainda está a carregar. Tente novamente.');
        }
        snapshot.querySelectorAll('script, iframe, object, embed, meta[http-equiv], .native-screen, .actions, .print-tools, .control-bar, .tg-report-export-bar, button, input[type=file]').forEach(el => el.remove());
        // html2canvas 1.4 measures glyphs in unscaled CSS pixels. Capturing a
        // zoomed print layout causes overlapping letters and wrong row boundaries.
        // Leave the native browser print rules intact; normalize only this copy.
        snapshot.head.insertAdjacentHTML('beforeend', `<style id="tg-pdf-capture">
            html,body{height:auto!important;overflow:visible!important;margin:0!important;padding:0!important;background:white!important}
            html,body,#pages,.sheet,.paper,.print-page{zoom:1!important;transform:none!important}
            .sheet,.paper,.print-page{box-sizing:border-box;width:100%!important;max-width:none!important;overflow:visible!important}
            .table-wrap,.section{overflow:visible!important}
            table{max-width:100%;min-width:0!important}
            table :is(td,th){height:auto!important;line-height:1.35!important;white-space:normal!important;overflow-wrap:anywhere;vertical-align:middle}
            .tg-pdf-value{box-sizing:border-box;min-width:0;max-width:100%;height:auto!important;line-height:1.35!important;white-space:pre-wrap;overflow-wrap:anywhere}
            .print-page table.ext :is(td,th),.print-page table.grid :is(td,th){padding:2px!important}
            .print-page,.sheet,.paper{margin:0 auto!important}
        </style>`);
        const frame = document.createElement('iframe');
        frame.title = 'Preparação do PDF';
        frame.setAttribute('aria-hidden', 'true');
        frame.setAttribute('sandbox', 'allow-same-origin');
        frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:1100px;border:0;pointer-events:none';
        try {
            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => reject(Error('O relatório demorou demasiado a carregar.')), 15000);
                frame.onload = () => { clearTimeout(timeout); resolve(); };
                frame.srcdoc = '<!doctype html>' + snapshot.documentElement.outerHTML;
                document.body.append(frame);
            });
            const sheet = frame.contentDocument.body;
            // Render the saved print layout in the isolated frame, including mobile devices.
            for (const style of frame.contentDocument.querySelectorAll('style')) {
                style.textContent = style.textContent.replace(/@media\s+print\s*\{/gi,'@media all {');
            }
            await frame.contentDocument.fonts.ready;
            // Keep the text of the saved controls in the normal flow. In particular,
            // RDI and SCIE have fields embedded within a declaration sentence.
            for (const field of sheet.querySelectorAll('select,textarea,input:not([type=hidden],[type=checkbox],[type=radio])')) {
                const css = frame.contentWindow.getComputedStyle(field);
                if (css.display === 'none') continue;
                const text = frame.contentDocument.createElement('span');
                text.className = 'tg-pdf-value';
                text.textContent = field.tagName === 'SELECT' ? field.selectedOptions[0]?.textContent || '' :
                    field.type === 'date' ? field.value.split('-').reverse().join('/') : field.value;
                const inline = field.classList.contains('inline-field') ||
                    (field.tagName !== 'TEXTAREA' && !field.closest('td,th,.cell,.config-field') && css.display.includes('inline'));
                Object.assign(text.style,{display:inline?'inline-block':'block',fontSize:css.fontSize,fontFamily:css.fontFamily,
                    fontWeight:css.fontWeight,color:css.color,textAlign:css.textAlign,
                    minHeight:'1.35em',padding:'0 1px',flex:'1 1 auto',verticalAlign:'baseline'});
                field.replaceWith(text);
            }
            const pdf = await window.PDFLib.PDFDocument.create();
            pdf.setTitle(title);
            // Measure the exact same unzoomed viewport that html2canvas will clone.
            const width = Math.ceil(sheet.getBoundingClientRect().width);
            const height = Math.ceil(Math.max(sheet.getBoundingClientRect().height, sheet.scrollHeight));
            const pageHeight = Math.floor(width * 277 / 190);
            if (!width || !height || height > pageHeight * 80) throw Error('O relatório é demasiado extenso para gerar o PDF.');
            const top = sheet.getBoundingClientRect().top;
            const rectFor = el => {
                const rect = el.getBoundingClientRect();
                return { start: rect.top - top, end: rect.bottom - top };
            };
            // Each logical equipment sheet begins a new PDF page. On longer sheets
            // split at the last complete row / text line rather than slicing glyphs.
            const sheets = [...sheet.querySelectorAll('.print-page,.paper.annex')].map(rectFor)
                .filter(r => r.end > r.start).map(r => Math.floor(r.start)).filter(y => y > 0 && y < height);
            const blocks = [...sheet.querySelectorAll('tr,figure,img,canvas,header,h1,h2,h3,p,.section-head,.signrow,.config-field,.final-grid .cell,.notes,.warn-strip')]
                .map(rectFor).filter(r => r.end > r.start && r.end - r.start < pageHeight);
            // Keep a section title with at least its first row/element, when possible.
            for (const heading of sheet.querySelectorAll('thead,.group-title,.section-head,h2,h3')) {
                const following = heading.matches('thead') ? heading.nextElementSibling?.querySelector('tr') :
                    heading.nextElementSibling;
                if (!following) continue;
                const start = rectFor(heading).start;
                const end = rectFor(following.matches('table') ? following.querySelector('tr') || following : following).end;
                if (end > start && end - start < pageHeight) blocks.push({start,end});
            }
            const walker = frame.contentDocument.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
            for (let node; (node = walker.nextNode());) {
                if (!node.textContent.trim()) continue;
                const range = frame.contentDocument.createRange();
                range.selectNodeContents(node);
                for (const rect of range.getClientRects()) {
                    if (rect.height && rect.width) blocks.push({start:rect.top-top,end:rect.bottom-top});
                }
            }
            const nextBreak = (start, limit) => {
                let end = limit;
                // Moving up can reveal another crossing block (nested rows/labels).
                // Never move back past the current page or loop on unusually tall text.
                while (end > start + 1) {
                    const crossing = blocks.filter(r => r.start < end && r.end > end && Math.floor(r.start) > start);
                    if (!crossing.length) break;
                    end = Math.floor(Math.min(...crossing.map(r => r.start)));
                }
                return end > start ? end : limit;
            };
            for (let start = 0; start < height;) {
                const logical = sheets.find(y => y > start);
                const limit = Math.min(start + pageHeight, height, logical ?? height);
                const end = limit === height || limit === logical ? limit : nextBreak(start, limit);
                if (pdf.getPageCount() >= 80) throw Error('O relatório é demasiado extenso para gerar o PDF.');
                const canvas = await window.html2canvas(sheet, { x: 0, y: start, width, height: end - start,
                    windowWidth: width, windowHeight: 1100, scrollX: 0, scrollY: 0,
                    scale: 2, useCORS: true, backgroundColor: '#ffffff' });
                const image = await pdf.embedJpg(canvas.toDataURL('image/jpeg', 0.94));
                const page = pdf.addPage([595.28,841.89]);
                const heightPt = (end - start) * 538.58 / width;
                page.drawImage(image,{x:28.35,y:813.54-heightPt,width:538.58,height:heightPt});
                canvas.width = canvas.height = 0;
                start = end;
            }
            return new Blob([await pdf.save()],{type:'application/pdf'});
        } finally {
            frame.remove();
        }
    }

    async function reportPdf(record, title) {
        let html = record.campos?.htmlSnapshot;
        if (!html && record.campos?.htmlSnapshotPath)
            html = await _obterTextoStorage(record.campos.htmlSnapshotPath);
        if (!html || !/<body\b/i.test(html)) throw Error('Não foi possível carregar o relatório guardado.');
        const pdf = await snapshotPdf(_tgPrepararJanelaRelatorio(html,true),title);
        if (!pdf.size) throw Error('O PDF está vazio.');
        return pdf;
    }

    async function downloadSpecialty(id, button) {
        if (button.disabled) return;
        const lookup = () => dados.relatoriosEspecialidade?.find(r => r.id === id && !r.rascunho && r.adminId === _tenantId());
        const record = lookup();
        if (!record) return alert('Relatório indisponível.');
        const label = button.innerHTML;
        button.disabled = true;
        button.textContent = 'A gerar PDF…';
        try {
            const title = 'Relatório ' + (record.tipo || '') + ' — ' + (record.numeroDocumento || id);
            const pdf = await reportPdf(record, title);
            if (lookup() !== record) throw Error('O relatório mudou. Volte a tentar.');
            download(window, pdf, filenameFor(title));
        } catch (error) {
            alert(error.message || 'Não foi possível descarregar o PDF.');
        } finally {
            button.innerHTML = label;
            button.disabled = false;
        }
    }

    async function sendSpecialty(id) {
        const lookup = () => dados.relatoriosEspecialidade?.find(r => r.id === id);
        const record = lookup();
        if (!canSend(record)) return alert('Sem autorização para enviar este relatório.');
        const dialog = document.createElement('dialog');
        dialog.style.cssText = 'width:min(420px,90vw);box-sizing:border-box;border:0;border-radius:14px;padding:22px;color:#153450;box-shadow:0 12px 50px #0003;overflow-wrap:anywhere';
        dialog.innerHTML = '<strong>Enviar ao cliente</strong><p role="status">A preparar o PDF…</p><div style="display:grid;gap:10px"></div><form method="dialog" style="margin-top:16px;text-align:right"><button class="btn btn-outline">Fechar</button></form>';
        document.body.append(dialog);
        dialog.onclose = () => dialog.remove();
        dialog.showModal();
        const status = dialog.querySelector('p');
        const title = 'Relatório ' + (record.tipo || '') + ' — ' + (record.numeroDocumento || id);
        const filename = filenameFor(title);
        try {
            const {recipient,message} = emailDetails(record,filename);
            function check() {
                const current = lookup();
                if (current !== record || recipientFor(current).recipient !== recipient)
                    throw Error('Os dados mudaram. Volte a preparar o e-mail.');
            }
            const pdf = await reportPdf(record,title);
            if (!dialog.open) return;
            check();
            status.textContent = title + ' · ' + recipient;
            function action(label,run) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'btn btn-outline';
                button.style.whiteSpace = 'normal';
                button.textContent = label;
                button.onclick = async () => {
                    button.disabled = true;
                    try { check(); await run(); }
                    catch(e) { if(e.name !== 'AbortError') status.textContent = e.message; }
                    finally { button.disabled = false; }
                };
                dialog.querySelector('div').append(button);
            }
            const file = new File([pdf],filename,{type:'application/pdf'});
            if (navigator.share && navigator.canShare?.({files:[file]})) {
                action('Partilhar PDF por e-mail', () => navigator.share({files:[file],title,text:message}));
                status.textContent += ' · Ao partilhar, selecione a aplicação de e-mail e indique o destinatário.';
            }
            action('Descarregar rascunho com PDF anexado', async () => {
                const draft = await draftFile(recipient,title,message,filename,pdf);
                check();
                if (!dialog.open) return;
                download(window,draft,filename.replace(/\.pdf$/i,'.eml'));
                status.textContent = 'Abra o ficheiro .eml numa aplicação de correio compatível e confirme o envio para ' + recipient + '.';
            });
            action('Abrir correio predefinido e anexar manualmente', () => {
                download(window,pdf,filename);
                status.textContent = 'Anexe o ficheiro ' + filename + ' à mensagem para ' + recipient + '.';
                location.href = emailUri(recipient,title,message);
            });
        } catch(e) { status.textContent = e.message || 'Não foi possível preparar o e-mail.'; }
    }

    window.TGReportDelivery = { canSend, emailControls, downloadSpecialty, sendSpecialty };
})();
