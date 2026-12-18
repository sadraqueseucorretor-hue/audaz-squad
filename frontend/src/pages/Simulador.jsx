import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import PlanoModal from './PlanoModal.jsx';
import { useDados } from '../context/DadosContext.jsx';
import { tituloDaAba } from '../utils/tituloAba.js';
import { sanitizarUrl } from '../utils/urls.js';

// Aba "Simulador": a ferramenta externa de propostas (link definido no painel). O site do simulador
// passou a bloquear a exibição dentro de outros sites (X-Frame-Options: SAMEORIGIN), então ele abre
// numa aba própria; aqui fica o passo a passo e o "Gerar plano" (a partir do "Código" da simulação).
export default function Simulador() {
  const navigate = useNavigate();
  const { site } = useDados();
  const link = site.simuladorUrl ? sanitizarUrl(site.simuladorUrl) : null;
  const url = link?.valida ? link.url : null;
  const [planoAberto, setPlanoAberto] = useState(false);

  useEffect(() => {
    document.title = tituloDaAba(site, 'Simulador');
  }, [site]);

  const voltar = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'));

  return (
    <div className="tabela-pagina">
      <header className="tabela-pagina__topo">
        <button type="button" className="btn-icone" onClick={voltar} aria-label="Voltar">
          <Icon name="arrowLeft" />
        </button>
        <Logo compacto />
        <div className="tabela-pagina__titulo">
          <strong>Simulador</strong>
          <span>Propostas e unidades disponíveis</span>
        </div>
        {url && (
          <a className="visor__botao visor__botao--claro" href={url} target="_blank" rel="noopener noreferrer" title="Abrir o simulador em nova aba">
            <Icon name="external" size={17} /> <span className="tabela-pagina__rotulo">Abrir simulador</span>
          </a>
        )}
        {/* Gera o plano de pagamento resumido a partir do código do simulador (botão "Código"). */}
        <button type="button" className="visor__botao" onClick={() => setPlanoAberto(true)}>
          <Icon name="download" size={17} /> <span className="tabela-pagina__rotulo">Gerar plano</span>
        </button>
      </header>

      <div className="tabela-pagina__conteudo">
        {url ? (
          <div className="visor__aviso simulador__abrir">
            <span className="visor__aviso-icone"><Icon name="calc" size={26} /></span>
            <strong>O simulador abre numa aba própria</strong>
            <p>O site do simulador não permite mais ser exibido dentro de outros sites. Ele abre numa aba nova, com tudo funcionando.</p>
            <a className="visor__botao visor__botao--claro" href={url} target="_blank" rel="noopener noreferrer">
              <Icon name="external" size={17} /> Abrir simulador
            </a>
            <ol className="simulador__passos">
              <li>Faça a simulação na aba do simulador.</li>
              <li>Clique em <b>“Código”</b> e copie o código da simulação.</li>
              <li>Volte aqui e clique em <b>“Gerar plano”</b> para baixar o resumo em PDF.</li>
            </ol>
            <button type="button" className="btn btn--ghost" onClick={() => setPlanoAberto(true)}>
              <Icon name="download" size={17} /> Gerar plano
            </button>
            <Link className="simulador__audaz" to="/simulador/audaz">
              <Icon name="calc" size={16} /> Novo: Simulador Audaz (em validação)
            </Link>
          </div>
        ) : (
          <p className="vazio">O simulador ainda não foi configurado no painel.</p>
        )}
      </div>
      <p className="simulador__aviso">
        <Icon name="info" size={14} /> Simulador por Corretor Desenrolado (Emanuel Santiago) · copie o “Código” da simulação e clique em “Gerar plano” para baixar o resumo em PDF.
      </p>
      <PlanoModal aberto={planoAberto} aoFechar={() => setPlanoAberto(false)} />
    </div>
  );
}
