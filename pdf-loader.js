
        window.addEventListener('load', function () {
            var scripts = [
                { src: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', integrity: 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk' },
                { src: 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js', integrity: 'sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx' },
                { src: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js', integrity: 'sha384-NElt3Op+9NBMCYaef5HxeJmU4Xeard/Lku8ek6hoPTvYkQPh3zLIrJP7KiRocsxO' },
                { src: 'vendor/leaflet-markercluster-1.5.3.js' },
                { src: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js', integrity: 'sha384-fCAW/rDWORTbQXSiB7mOg0QtQ5c+r0f544y6XoKjuVva0nMBlCpNUjiFeG5iMdS3' },
                { src: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', integrity: 'sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw' }
            ];
            var folhaLeaflet = document.createElement('link');
            folhaLeaflet.rel = 'stylesheet';
            folhaLeaflet.integrity = 'sha384-c6Rcwz4e4CITMbu/NBmnNS8yN2sC3cUElMEMfP3vqqKFp7GOYaaBBCqmaWBjmkjb';
            folhaLeaflet.crossOrigin = 'anonymous';
            folhaLeaflet.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
            document.head.appendChild(folhaLeaflet);
            scripts.forEach(function (asset) {
                var s = document.createElement('script');
                if (asset.integrity) {
                    s.integrity = asset.integrity;
                    s.crossOrigin = 'anonymous';
                }
                s.src = asset.src;
                // IMPORTANTE: scripts criados assim executam por defeito em modo "async" — cada
                // um corre assim que acaba de descarregar, não pela ordem da lista. Isso é um
                // problema aqui porque o jspdf-autotable PRECISA que o jsPDF já esteja pronto
                // antes de se anexar a ele; se calhasse de descarregar primeiro, ficava sem
                // efeito nenhum (e daí o erro "Componente de tabelas do PDF não carregado",
                // de forma imprevisível). "async = false" mantém o download em paralelo, mas
                // força a EXECUÇÃO a respeitar a ordem em que os scripts foram pedidos.
                s.async = false;
                if (asset.src === 'vendor/leaflet-markercluster-1.5.3.js') {
                    s.onload = function () { document.dispatchEvent(new Event('tg:map-ready')); };
                    s.onerror = function () { window._tgMapaBibliotecasErro = true; document.dispatchEvent(new Event('tg:map-ready')); };
                }
                document.body.appendChild(s);
            });
        });
    