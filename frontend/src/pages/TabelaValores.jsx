import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import GaleriaTabelas from '../components/GaleriaTabelas.jsx';
import { useDados } from '../context/DadosContext.jsx';
import { tituloDaAba } from '../utils/tituloAba.js';
import { analisarUrlMaterial } from '../utils/materiais.js';
import { carregarMenuPlanilha, listarAbasPlanilha, urlAbaPlanilha } from '../utils/planilha.js';
import { escolherFonte, fontesCadastradas } from '../utils/tabelas.js';

// Aba "Tabela de valores": a planilha (Google Sheets) cadastrada no admin, em tela cheia,
// com um menu próprio das abas da planilha (os links internos dela não funcionam embutidos).
// Com mais de uma tabela cadastrada (Direcional, Riva), um botão para cada uma (?fonte=riva).
export default function TabelaValores() {
  const navigate = useNavigate();
  const { site, siteCarregado } = useDados();
  const [params, setParams] = useSearchParams();
  const fontes = fontesCadastradas(site);
  const fonte = escolherFonte(site, params.get('fonte'));
  const urlTabela = fonte ? site[fonte.campo] : '';
  const analise = urlTabela ? analisarUrlMaterial(urlTabela) : null;
  const planilha = analise?.valido && analise.drive?.tipo === 'planilha' ? analise.drive : null;
  // Link de pasta: mostra a galeria com todas as tabelas (PDFs) da pasta.
  const pasta = analise?.valido && analise.drive?.tipo === 'pasta' ? analise.drive : null;
  const gidInicial = planilha?.urlPreview.match(/gid=(\d+)/)?.[1] || '';

  // Abas e menu ficam guardados junto com a planilha de onde vieram: ao trocar de tabela
  // (Direcional ↔ Riva) não aparecem as abas da anterior.
  const chave = planilha ? `${fonte.chave}:${planilha.id}` : '';
  const [abasDe, setAbasDe] = useState({ chave: '', lista: [] });
  const abas = abasDe.chave === chave ? abasDe.lista : [];
  const [carregou, setCarregou] = useState(false);
  const [menuDe, setMenuDe] = useState({ chave: '', menu: null });
  const abaAtual = params.get('aba') || gidInicial || abas[0]?.gid || '';
  // Aba de menu da planilha: a chamada "MENU" (ou a do link cadastrado / a primeira).
  const menuGid = abas.find((a) => /^menu$/i.test(a.nome))?.gid || gidInicial || abas[0]?.gid || '';
  const menu = menuDe.chave === `${chave}:${menuGid}` ? menuDe.menu : null;

  useEffect(() => {
    let ativo = true;
    if (planilha && menuGid) {
      carregarMenuPlanilha(planilha.id, menuGid).then((m) => ativo && setMenuDe({ chave: `${chave}:${menuGid}`, menu: m }));
    }
    return () => {
      ativo = false;
    };
  }, [chave, menuGid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mantém o empreendimento escolhido visível na barra de abas (ela rola na horizontal).
  useEffect(() => {
    document.querySelector('.tabela-abas__item.ativo')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [abaAtual, abas.length]);

  // Na aba de menu, o site desenha o menu clicável (os links da planilha embutida não funcionam).
  const mostrarMenu = Boolean(menu) && abaAtual === menuGid;

  useEffect(() => {
    document.title = tituloDaAba(site, 'Tabela de valores');
  }, [site]);

  useEffect(() => {
    let ativo = true;
    if (planilha) listarAbasPlanilha(planilha.id).then((lista) => ativo && setAbasDe({ chave, lista }));
    return () => {
      ativo = false;
    };
  }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mantém a tabela escolhida (?fonte=) ao trocar de aba.
  const comFonte = (extra = {}) => ({ ...(params.get('fonte') ? { fonte: params.get('fonte') } : {}), ...extra });
  const escolherAba = (gid) => {
    setCarregou(false);
    setParams(comFonte(gid ? { aba: gid } : {}), { replace: true });
  };
  const escolherFonteTabela = (chaveFonte) => {
    if (chaveFonte === fonte?.chave) return;
    setCarregou(false);
    setParams({ fonte: chaveFonte }, { replace: true });
  };

  const voltar = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'));
  const embutivel = analise?.valido && analise.modo === 'iframe';
  const src = planilha ? urlAbaPlanilha(planilha.id, abaAtual) : analise?.urlPreview;

  return (
    <div className="tabela-pagina">
      <header className="tabela-pagina__topo">
        <button type="button" className="btn-icone" onClick={voltar} aria-label="Voltar">
          <Icon name="arrowLeft" />
        </button>
        <Logo compacto />
        <div className="tabela-pagina__titulo">
          <strong>Tabela de valores</strong>
          <span>{abas.find((a) => a.gid === abaAtual)?.nome || fonte?.rotulo || site.marca}</span>
        </div>
        {fontes.length > 1 && (
          <div className="tabela-fontes" role="group" aria-label="Construtora">
            {fontes.map((f) => (
              <button
                key={f.chave}
                type="button"
                className={`tabela-fontes__item ${f.chave === fonte?.chave ? 'ativo' : ''}`}
                aria-pressed={f.chave === fonte?.chave}
                onClick={() => escolherFonteTabela(f.chave)}
              >
                {f.rotulo}
              </button>
            ))}
          </div>
        )}
        {analise?.valido && !pasta && (
          <a className="visor__botao" href={analise.urlOriginal} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={17} /> <span className="tabela-pagina__rotulo">{planilha ? 'Abrir planilha original' : 'Abrir em nova aba'}</span>
          </a>
        )}
      </header>

      {abas.length > 1 && (
        <nav className="tabela-abas" aria-label="Empreendimentos da tabela">
          {abas.map((aba) => (
            <button
              key={aba.gid}
              type="button"
              className={`tabela-abas__item ${aba.gid === abaAtual ? 'ativo' : ''}`}
              aria-pressed={aba.gid === abaAtual}
              onClick={() => escolherAba(aba.gid)}
            >
              {aba.nome}
            </button>
          ))}
        </nav>
      )}

      <div className="tabela-pagina__conteudo">
        {!siteCarregado ? null : pasta ? (
          <GaleriaTabelas key={pasta.id} pastaId={pasta.id} urlPasta={analise.urlOriginal} />
        ) : mostrarMenu ? (
          <MenuTabela menu={menu} onEscolher={escolherAba} />
        ) : embutivel ? (
          <>
            {!carregou && (
              <div className="visor__camada" aria-live="polite">
                <span className="visor__spinner" aria-hidden="true" />
                <p>Carregando tabela…</p>
              </div>
            )}
            <iframe
              key={src}
              className="visor__frame"
              src={src}
              title="Tabela de valores"
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads"
              onLoad={() => setCarregou(true)}
            />
          </>
        ) : (
          <div className="visor__aviso">
            <span className="visor__aviso-icone"><Icon name="table" size={26} /></span>
            <strong>{analise?.valido ? 'A tabela abre fora do Audaz Squad' : 'Tabela de valores em breve'}</strong>
            <p>
              {analise?.valido
                ? 'O endereço cadastrado não permite exibição aqui dentro. Use o botão acima para abrir.'
                : 'A tabela de valores ainda não foi publicada.'}
            </p>
            <Link to="/" className="visor__botao visor__botao--claro">Voltar aos empreendimentos</Link>
          </div>
        )}
      </div>
    </div>
  );
}

// Menu clicável montado a partir da aba MENU da planilha (mesmos grupos "Linha …" e links).
function MenuTabela({ menu, onEscolher }) {
  return (
    <div className="tabela-menu">
      <div className="tabela-menu__interno">
        {menu.titulo && <h2 className="tabela-menu__titulo">{menu.titulo}</h2>}
        {menu.destaques.length > 0 && (
          <div className="tabela-menu__destaques">
            {menu.destaques.map((d) => (
              <button key={d.gid} type="button" className="tabela-menu__destaque" onClick={() => onEscolher(d.gid)}>
                <Icon name="tag" size={18} /> {d.nome}
              </button>
            ))}
          </div>
        )}
        <p className="tabela-menu__rotulo">Empreendimentos</p>
        <div className="tabela-menu__linhas">
          {menu.linhas.map((linha) => (
            <section key={linha.nome} className="tabela-menu__linha">
              <h3>{linha.nome}</h3>
              <div className="tabela-menu__itens">
                {linha.itens.map((item) => (
                  <button key={item.gid} type="button" className="tabela-menu__item" onClick={() => onEscolher(item.gid)}>
                    <span>{item.nome}</span>
                    <Icon name="arrowRight" size={16} />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
