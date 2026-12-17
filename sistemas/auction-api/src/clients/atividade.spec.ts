// Clientes, imóveis e textos fictícios (nomes de exemplo, CPF inventado).
import { DescricoesDeAtividade } from '../auth/atividade.js';
import { AtividadeDosImoveis } from '../properties/atividade.js';
import { PropertiesService } from '../properties/properties.service.js';
import { PropertyListService } from '../properties/property-list.service.js';
import { PropertyQueries } from '../properties/property-queries.js';
import { AtividadeDasSimulacoes } from '../simulations/atividade.js';
import { bancoDeTeste } from '../testing/test-database.js';
import { AtividadeDosClientes } from './atividade.js';
import { fonte } from '../testing/clientes-de-teste.js';

describe('registro de atividade', () => {
  it('funil: nome do cliente e do imóvel; mesma etapa sem valor novo é só nota', () => {
    const banco = bancoDeTeste();
    const db = banco.db;
    db.prepare(
      `INSERT INTO clientes (id, nome, perfil, criado_em, atualizado_em)
       VALUES (7, 'Cliente Exemplo', 'familia', '2030-01-01T09:00:00', '2030-01-01T09:00:00')`,
    ).run();
    db.prepare(
      `INSERT INTO imoveis (id, fonte, id_fonte, uf, cidade, bairro, preco, situacao, estagio, primeira_vez, ultima_vez)
       VALUES (9, 'caixa', '1', 'SP', 'Cidade Exemplo', 'Centro', 100000, 'ativo', 'identificado',
               '2030-01-01T00:00:00', '2030-01-01T00:00:00')`,
    ).run();
    const descricoes = new DescricoesDeAtividade(banco);
    const imoveis = new PropertiesService(banco, [fonte]);
    const consultas = new PropertyQueries(
      banco,
      imoveis,
      new PropertyListService(banco, imoveis),
    );
    new AtividadeDosClientes(descricoes, banco, consultas).onModuleInit();
    new AtividadeDosImoveis(descricoes, consultas).onModuleInit();
    new AtividadeDasSimulacoes(descricoes, consultas).onModuleInit();

    expect(
      descricoes.descrever('POST', '/clients/7/funnel', {
        imovel_id: 9,
        etapa: 'lance',
        valor: 275000,
        nota: 'cliente pediu',
      }),
    ).toEqual({
      acao: 'Funil: Lance',
      detalhe:
        'Cliente Exemplo · imóvel 9 (Centro, Cidade Exemplo) · R$ 275.000 · nota: cliente pediu',
    });
    db.prepare(
      `INSERT INTO funil_eventos (cliente_id, imovel_id, etapa, valor, quando)
       VALUES (7, 9, 'lance', 275000, '2030-01-01T09:30:00')`,
    ).run();
    expect(
      descricoes.descrever('POST', '/clients/7/funnel', {
        imovel_id: 9,
        etapa: 'lance',
        nota: 'ligar amanhã',
      })?.acao,
    ).toBe('Funil: nota');
    expect(descricoes.descrever('PUT', '/clients/8', {})?.detalhe).toBe(
      'cliente 8',
    );
    expect(
      descricoes.descrever('POST', '/properties/9/screening', {
        para: 'analisar',
      }),
    ).toEqual({
      acao: 'Triagem',
      detalhe: 'imóvel 9 (Centro, Cidade Exemplo) → analisar',
    });
    expect(
      descricoes.descrever('POST', '/properties/404/simulation', {}),
    ).toEqual({ acao: 'Salvou simulação', detalhe: 'imóvel 404' });
  });
});
