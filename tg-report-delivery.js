(function () {
    'use strict';

    const maxPdfBytes = 8 * 1024 * 1024;
    const filenameFor = label => (String(label).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 110) || 'relatorio') + '.pdf';

    function canSend(record) {
        return record?.clienteId && !record.rascunho && _podeGerirRegisto(record) && _licencaValidaTenant();
    }

    function emailDialog(host, { kind, record, title, filename, createPdf }) {
        if (!canSend(record)) return;
        const client = dados.clientes?.find(c => c.id === record.clienteId && c.adminId === record.adminId);
        const recipient = String(client?.email || '').trim();
        if (!recipient) {
            host.alert('Adicione um endereço de e-mail à ficha deste cliente para enviar o relatório.');
            return;
        }

        const doc = host.document;
        if (doc.getElementById('tgReportEmail')) return;
        const dialog = doc.createElement('dialog');
        dialog.id = 'tgReportEmail';
        dialog.setAttribute('aria-labelledby', 'tgReportEmailTitle');
        dialog.style.cssText = 'box-sizing:border-box;width:min(540px,calc(100% - 24px));max-height:calc(100% - 24px);overflow:auto;border:1px solid #cbd5e1;border-radius:14px;padding:22px;color:#152a52;background:white;font:16px system-ui;';
        dialog.innerHTML = `
            <form style="display:grid;gap:14px;margin:0">
                <h2 id="tgReportEmailTitle" style="font-size:20px;margin:0">Enviar relatório por e-mail</h2>
                <label style="display:grid;gap:4px">Para <input name="recipient" type="email" readonly></label>
                <label style="display:grid;gap:4px">Assunto <input name="subject" required maxlength="160" autofocus></label>
                <label style="display:grid;gap:4px">Mensagem <textarea name="message" rows="4" required maxlength="4000"></textarea></label>
                <div data-attachment style="background:#f1f5f9;padding:12px;border-radius:6px;overflow-wrap:anywhere"></div>
                <div data-status role="status" aria-live="polite"></div>
                <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
                    <button type="button" data-close>Cancelar</button>
                    <button type="submit" style="background:#155bc7;color:white;border-color:#155bc7">Enviar e-mail</button>
                </div>
            </form>`;
        dialog.querySelectorAll('input,textarea,button').forEach(el => {
            el.style.cssText += ';font:inherit;box-sizing:border-box;border:1px solid #aebdd0;border-radius:6px;padding:9px;';
        });
        const form = dialog.querySelector('form');
        const { subject, message } = form.elements;
        form.elements.recipient.value = recipient;
        subject.value = title.replace(/\s+/g, ' ').slice(0, 160);
        message.value = 'Bom dia,\n\nSegue em anexo o relatório da intervenção.\n\nCom os melhores cumprimentos.';
        dialog.querySelector('[data-attachment]').textContent = filename;
        const status = dialog.querySelector('[data-status]');
        const close = dialog.querySelector('[data-close]');
        const submit = dialog.querySelector('[type=submit]');
        let busy = false;
        close.onclick = () => dialog.close();
        dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        const identity = usuarioLogado?.id;
        function checkAccess() {
            if (usuarioLogado?.id !== identity || !canSend(record) || !dialog.isConnected || host.closed) {
                throw Error('A sessão ou as permissões mudaram. Reabra o relatório.');
            }
        }
        form.onsubmit = async event => {
            event.preventDefault();
            if (busy || submit.disabled) return;
            if (!subject.value.trim() || !message.value.trim()) {
                status.textContent = 'Preencha o assunto e a mensagem.';
                return;
            }
            const details = { subject: subject.value.trim(), message: message.value.trim() };
            busy = true;
            submit.disabled = close.disabled = subject.readOnly = message.readOnly = true;
            status.textContent = 'A preparar o PDF…';
            try {
                checkAccess();
                const pdf = await createPdf();
                checkAccess();
                if (!pdf?.size) throw Error('Não foi possível gerar o PDF.');
                if (pdf.size > maxPdfBytes) throw Error('O PDF excede o limite de 8 MB para envio por e-mail.');
                const dataUrl = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = () => reject(Error('Não foi possível ler o PDF.'));
                    reader.readAsDataURL(pdf);
                });
                checkAccess();
                status.textContent = 'A enviar o e-mail…';
                const { data, error } = await supa.functions.invoke('enviar-relatorio-cliente', {
                    body: { kind, id: record.id, recipient, ...details, filename, pdf: dataUrl.split(',')[1] }
                });
                if (error || data?.ok !== true) {
                    const failure = await error?.context?.json?.().catch(() => null);
                    throw Error(failure?.erro || data?.erro || 'O servidor não confirmou o envio.');
                }
                status.textContent = 'Relatório enviado para ' + recipient + '.';
                close.textContent = 'Fechar';
                submit.hidden = true;
            } catch (error) {
                status.textContent = error.message || 'Não foi possível enviar o relatório.';
                submit.disabled = subject.readOnly = message.readOnly = false;
            } finally {
                busy = close.disabled = false;
            }
        };
        doc.body.append(dialog);
        dialog.showModal();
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

    async function snapshotPdf(html, filename) {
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
            pdf.setProperties({ title: filename.replace(/\.pdf$/i, '') });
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
                <button type="button" data-send>Enviar por e-mail ao cliente</button>
                <button type="button" data-print>Imprimir</button>
            </div>`;
        controls.querySelectorAll('button').forEach(el => {
            el.style.cssText = 'border:0;background:white;color:#152a52;text-align:left;font:inherit;cursor:pointer;padding:12px';
        });
        const os = dados.servicos?.find(s => s.id === record.servicoId && s.adminId === record.adminId);
        const reference = record.numeroDocumento || os?.numeroRegisto || record.id;
        const title = 'Relatório ' + (record.tipo || 'de especialidade') + ' — ' + reference;
        const filename = filenameFor(title);
        const createPdf = () => snapshotPdf(html, filename);
        const save = controls.querySelector('[data-download]');
        save.onclick = async () => {
            save.disabled = true;
            save.textContent = 'A preparar o PDF…';
            try {
                download(host, await createPdf(), filename);
                controls.open = false;
            } catch (error) {
                host.alert(error.message);
            } finally {
                save.disabled = false;
                save.textContent = 'Descarregar PDF';
            }
        };
        const send = controls.querySelector('[data-send]');
        send.hidden = !canSend(record);
        send.onclick = () => {
            controls.open = false;
            emailDialog(host, { kind: 'especialidade', record, title, filename, createPdf });
        };
        controls.querySelector('[data-print]').onclick = () => {
            controls.open = false;
            print();
        };
        container.append(controls);
        return controls;
    }

    window.TGReportDelivery = { canSend, emailDialog, filenameFor, specialtyMenu };
})();
