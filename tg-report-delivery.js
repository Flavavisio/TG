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
        controls.innerHTML = `
            <button type="button" class="btn btn-outline" data-prepare-email>Preparar e-mail ao cliente</button>
            <p role="status" data-email-status hidden></p>
            <span data-email-ready hidden>
                <a class="btn btn-primary" data-open-email>Abrir e-mail</a>
                <button type="button" class="btn btn-outline" data-download-email>Descarregar e-mail com PDF</button>
            </span>`;
        const prepare = controls.querySelector('[data-prepare-email]');
        const status = controls.querySelector('[data-email-status]');
        const open = controls.querySelector('[data-open-email]');
        const downloadEmail = controls.querySelector('[data-download-email]');
        const ready = controls.querySelector('[data-email-ready]');
        let prepared;
        function show(message) {
            status.hidden = false;
            status.textContent = message;
        }
        prepare.onclick = async () => {
            prepare.disabled = true;
            ready.hidden = true;
            open.removeAttribute('href');
            prepared = undefined;
            show('A preparar o PDF para o cliente…');
            try {
                // Check the recipient before generating the file and again before offering the draft.
                recipientFor(record);
                const pdf = await createPdf();
                if (!controls.isConnected) return;
                if (!pdf?.blob?.size || !pdf.filename) throw Error('Não foi possível preparar o PDF do relatório.');
                const filename = filenameFor(pdf.filename.replace(/\.pdf$/i, ''));
                const { recipient, message } = emailDetails(record, filename);
                download(host, pdf.blob, filename);
                prepared = { filename, blob: pdf.blob };
                open.href = emailUri(recipient, title, message);
                show('Anexe «' + filename + '» ao abrir o e-mail. Se a aplicação não abrir, descarregue o e-mail com o PDF já incluído.');
                ready.hidden = false;
                open.focus();
            } catch (error) {
                show(error.message || 'Não foi possível preparar o relatório.');
            } finally {
                prepare.disabled = false;
            }
        };
        open.onclick = event => {
            try {
                const { recipient, message } = emailDetails(record, prepared.filename);
                open.href = emailUri(recipient, title, message);
            } catch (error) {
                event.preventDefault();
                open.removeAttribute('href');
                show(error.message);
            }
        };
        downloadEmail.onclick = async () => {
            if (!prepared) return;
            const pdf = prepared;
            downloadEmail.disabled = true;
            try {
                const { recipient, message } = emailDetails(record, pdf.filename);
                const draft = await draftFile(recipient, title, message, pdf.filename, pdf.blob);
                if (!controls.isConnected || prepared !== pdf) return;
                if (recipientFor(record).recipient !== recipient) throw Error('O endereço do cliente mudou. Volte a descarregar o e-mail.');
                download(host, draft, pdf.filename.replace(/\.pdf$/i, '.eml'));
                show('Abra o ficheiro .eml descarregado na sua aplicação de e-mail.');
            } catch (error) {
                show(error.message || 'Não foi possível descarregar o e-mail.');
            } finally {
                downloadEmail.disabled = false;
            }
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
        if (!window.jspdf?.jsPDF || !window.html2canvas) {
            throw Error('O componente de PDF ainda está a carregar. Tente novamente.');
        }
        snapshot.querySelectorAll('script, iframe, object, embed, meta[http-equiv], .native-screen, .actions, .print-tools, button, input[type=file]').forEach(el => el.remove());
        snapshot.head.insertAdjacentHTML('beforeend', '<style>html,body{height:auto!important;overflow:visible!important}body{margin:0!important;background:white!important}</style>');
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
            const pdf = new window.jspdf.jsPDF({ compress: true });
            pdf.setProperties({ title });
            const width = 800;
            const height = sheet.scrollHeight;
            const pageHeight = Math.floor(width * 277 / 190);
            if (!height || height > pageHeight * 80) throw Error('O relatório é demasiado extenso para gerar o PDF.');
            const top = sheet.getBoundingClientRect().top;
            const boundaries = [...sheet.querySelectorAll('tr,figure,section,h1,h2,h3,p,.section-head,.signrow,.config-field,.print-page')]
                .flatMap(el => {
                    const rect = el.getBoundingClientRect();
                    return rect.height && rect.height < pageHeight ? [{ start: rect.top - top, end: rect.bottom - top }] : [];
                });
            for (let start = 0; start < height;) {
                const limit = Math.min(start + pageHeight, height);
                const crossing = boundaries.filter(rect => rect.start > start + pageHeight / 2 && rect.start < limit && rect.end > limit);
                const end = crossing.length ? Math.floor(Math.min(...crossing.map(rect => rect.start))) : limit;
                const canvas = await window.html2canvas(sheet, { x: 0, y: start, width, height: end - start, scale: 1.5, useCORS: true });
                if (start > 0) pdf.addPage();
                pdf.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 10, 10, 190, (end - start) * 190 / width);
                canvas.width = canvas.height = 0;
                start = end;
            }
            return pdf.output('blob');
        } finally {
            frame.remove();
        }
    }

    function specialtyMenu(host, container, record, html, print) {
        const doc = host.document;
        const controls = doc.createElement('details');
        controls.className = 'tg-report-export-menu';
        controls.style.cssText = 'position:relative;flex-shrink:0;color:#152a52;font:600 14px system-ui;margin:0;';
        controls.innerHTML = `
            <summary style="cursor:pointer;background:#155bc7;color:white;border-radius:7px;padding:10px">Exportar</summary>
            <div style="position:absolute;z-index:10;right:0;min-width:215px;background:white;border:1px solid #cbd5e1;border-radius:7px;box-shadow:0 6px 20px #0002;padding:4px;display:grid">
                <button type="button" data-download>Descarregar PDF</button>
                <button type="button" data-print>Imprimir</button>
            </div>`;
        controls.querySelectorAll('button').forEach(el => {
            el.style.cssText = 'border:0;background:white;color:#152a52;text-align:left;font:inherit;cursor:pointer;padding:12px';
        });
        const os = dados.servicos?.find(s => s.id === record.servicoId && s.adminId === record.adminId);
        const reference = record.numeroDocumento || os?.numeroRegisto || record.id;
        const title = 'Relatório ' + (record.tipo || 'de especialidade') + ' — ' + reference;
        const filename = filenameFor(title);
        let pendingPdf;
        const createPdf = () => {
            pendingPdf ??= snapshotPdf(html, title).then(blob => ({ blob, filename })).finally(() => { pendingPdf = undefined; });
            return pendingPdf;
        };
        const save = controls.querySelector('[data-download]');
        save.onclick = async () => {
            save.disabled = true;
            save.textContent = 'A preparar o PDF…';
            try {
                const pdf = await createPdf();
                download(host, pdf.blob, pdf.filename);
                controls.open = false;
            } catch (error) {
                host.alert(error.message);
            } finally {
                save.disabled = false;
                save.textContent = 'Descarregar PDF';
            }
        };
        if (canSend(record)) {
            const email = emailControls(host, record, title, createPdf);
            email.style.cssText = 'border-top:1px solid #cbd5e1;padding:4px;overflow-wrap:anywhere';
            email.querySelector('[role="status"]').style.cssText = 'padding:0 8px;font-size:.85rem;font-weight:400';
            email.querySelectorAll('button, a').forEach(el => { el.style.cssText = save.style.cssText; });
            save.parentElement.append(email);
        }
        controls.querySelector('[data-print]').onclick = () => {
            controls.open = false;
            print();
        };
        container.append(controls);
        return controls;
    }

    window.TGReportDelivery = { canSend, emailControls, specialtyMenu };
})();
