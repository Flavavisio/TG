(function () {
    'use strict';

    const filenameFor = label => (String(label).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 110) || 'relatorio') + '.pdf';

    function canSend(record) {
        return record?.clienteId && !record.rascunho && _podeGerirRegisto(record) && _licencaValidaTenant();
    }

    function openEmail(host, record, title) {
        if (!canSend(record)) return;
        const client = dados.clientes?.find(c => c.id === record.clienteId && c.adminId === record.adminId);
        const recipient = String(client?.email || '').trim();
        if (!/^[^\s@,;<>?&#]+@[^\s@,;<>?&#]+\.[^\s@,;<>?&#]+$/.test(recipient)) {
            host.alert('Confirme o endereço de e-mail na ficha deste cliente.');
            return;
        }
        const greeting = client.nome ? 'Exmo(a). ' + client.nome + ',' : 'Bom dia,';
        const message = greeting + '\n\nSegue o relatório da intervenção.\n\nCom os melhores cumprimentos.';
        const address = encodeURIComponent(recipient).replace('%40', '@');
        host.location.href = 'mailto:' + address + '?subject=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(message);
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
            openEmail(host, record, title);
        };
        controls.querySelector('[data-print]').onclick = () => {
            controls.open = false;
            print();
        };
        container.append(controls);
        return controls;
    }

    window.TGReportDelivery = { canSend, openEmail, specialtyMenu };
})();
