import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

// Janela COMPARTILHAR PLANO: ao abrir, salva a versão (gerar) e mostra o resumo com o link.
// Sem formulário: só copiar ou enviar pelo WhatsApp.
export default function CompartilharPlano({ atualizado, gerar, textoCom, onFechar }) {
  const [estado, setEstado] = useState({ carregando: true });
  const [copiado, setCopiado] = useState(false);
  const pedido = useRef(null);

  useEffect(() => {
    // um pedido só, mesmo com o StrictMode montando duas vezes
    if (!pedido.current) pedido.current = gerar();
    let vivo = true;
    pedido.current
      .then((res) => vivo && setEstado({ ...res, texto: textoCom(res) }))
      .catch((e) => vivo && setEstado({ erro: e.message || 'Não foi possível gerar o link.' }));
    return () => { vivo = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const fechar = (e) => e.key === 'Escape' && onFechar(estado);
    window.addEventListener('keydown', fechar);
    return () => window.removeEventListener('keydown', fechar);
  }, [estado, onFechar]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(estado.texto);
    } catch {
      // navegadores sem a API: seleciona o texto para copiar à mão
      const area = document.getElementById('comp-texto');
      area?.select();
      document.execCommand?.('copy');
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  }
  const whatsapp = estado.texto ? `https://wa.me/?text=${encodeURIComponent(estado.texto)}` : null;
  const titulo = atualizado ? 'COMPARTILHAR PLANO ATUALIZADO' : 'COMPARTILHAR PLANO';

  return (
    <div className="escolher comp" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.target === e.currentTarget && onFechar(estado)}>
      <div className="escolher__janela comp__janela">
        <div className="escolher__topo">
          <div>
            <strong>{titulo}</strong>
            <span>{estado.versao ? `Versão ${estado.versao} salva · link exclusivo desta versão` : 'Salvando o plano…'}</span>
          </div>
          <button type="button" className="escolher__fechar" aria-label="Fechar" onClick={() => onFechar(estado)}><Icon name="close" size={18} /></button>
        </div>
        <div className="comp__conteudo">
          {estado.carregando && <p className="escolher__aviso">Gerando o link…</p>}
          {estado.erro && <p className="sim__aviso" role="alert">{estado.erro}</p>}
          {estado.texto && (
            <>
              <label className="comp__link">
                <span>Link do plano</span>
                <input readOnly value={estado.link} onFocus={(e) => e.target.select()} />
              </label>
              <textarea id="comp-texto" className="comp__texto" readOnly value={estado.texto} rows={14} aria-label="Resumo do plano" />
              <div className="comp__acoes">
                <button type="button" className="btn btn--primary" onClick={copiar}><Icon name={copiado ? 'check' : 'copy'} size={17} /> {copiado ? 'COPIADO' : 'COPIAR RESUMO + LINK'}</button>
                <a className="btn comp__whats" href={whatsapp} target="_blank" rel="noopener noreferrer"><Icon name="share" size={17} /> ENVIAR PELO WHATSAPP</a>
              </div>
              <p className="sim__nota">Quem tiver o link vê esta versão e pode editar e compartilhar uma versão nova — esta nunca é alterada.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
