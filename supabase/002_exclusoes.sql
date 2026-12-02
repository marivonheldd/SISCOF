-- =====================================================================
-- SISCOF – Atualização 002: exclusão de entradas e saídas pelo ADM
-- Rode no Supabase: SQL Editor > New query > cole este arquivo > Run
-- (Pode rodar mais de uma vez; não apaga dados.)
-- =====================================================================

-- Registro permanente de tudo que foi excluído
create table if not exists exclusoes (
  id           uuid primary key default gen_random_uuid(),
  tipo         text not null check (tipo in ('entrada', 'saida')),
  registro_id  uuid not null,
  dados        jsonb not null,
  motivo       text not null,
  usuario      text not null,
  excluido_em  timestamptz not null default now(),
  constraint exclusoes_motivo_ck check (length(trim(motivo)) >= 5)
);
create index if not exists exclusoes_data_idx on exclusoes (excluido_em desc);

-- O registro de exclusões não pode ser alterado nem apagado
create or replace function bloquear_alteracao_exclusoes() returns trigger
language plpgsql as $$
begin
  raise exception 'O registro de exclusões não pode ser alterado ou apagado.';
end $$;

drop trigger if exists exclusoes_imutavel on exclusoes;
create trigger exclusoes_imutavel before update or delete on exclusoes
  for each row execute function bloquear_alteracao_exclusoes();

-- O histórico continua protegido; só as funções abaixo liberam a exclusão,
-- e apenas dentro da própria transação.
create or replace function bloquear_alteracao_historico() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and current_setting('siscof.exclusao_autorizada', true) = 'sim' then
    return old;
  end if;
  raise exception 'O histórico de movimentações não pode ser alterado ou excluído.';
end $$;

-- ---------------------------------------------------------------------
-- Excluir SAÍDA: devolve a quantidade ao saldo do lote
-- ---------------------------------------------------------------------
create or replace function excluir_saida(p_id uuid, p_motivo text, p_usuario text)
returns void
language plpgsql as $$
declare
  v_s saidas%rowtype;
  v_e entradas%rowtype;
  v_p produtos%rowtype;
begin
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Informe o motivo da exclusão (mínimo 5 caracteres).';
  end if;

  select * into v_s from saidas where id = p_id for update;
  if not found then raise exception 'Saída não encontrada (pode já ter sido excluída).'; end if;
  select * into v_e from entradas where id = v_s.entrada_id for update;
  select * into v_p from produtos where id = v_s.produto_id;

  insert into exclusoes (tipo, registro_id, dados, motivo, usuario)
  values ('saida', v_s.id,
          to_jsonb(v_s) || jsonb_build_object('produto', v_p.nome, 'codigo', v_p.codigo,
                                              'lote', v_e.lote, 'numero_gf', v_e.numero_gf),
          trim(p_motivo), p_usuario);

  update entradas set saldo = saldo + v_s.quantidade where id = v_e.id;

  perform set_config('siscof.exclusao_autorizada', 'sim', true);
  delete from saidas where id = v_s.id;
  perform set_config('siscof.exclusao_autorizada', 'nao', true);
end $$;

-- ---------------------------------------------------------------------
-- Excluir ENTRADA: só se o lote ainda não teve nenhuma saída
-- ---------------------------------------------------------------------
create or replace function excluir_entrada(p_id uuid, p_motivo text, p_usuario text)
returns void
language plpgsql as $$
declare
  v_e entradas%rowtype;
  v_p produtos%rowtype;
  v_n integer;
begin
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Informe o motivo da exclusão (mínimo 5 caracteres).';
  end if;

  select * into v_e from entradas where id = p_id for update;
  if not found then raise exception 'Entrada não encontrada (pode já ter sido excluída).'; end if;

  select count(*) into v_n from saidas where entrada_id = v_e.id;
  if v_n > 0 then
    raise exception 'O lote % já teve % saída(s). Exclua essas saídas primeiro e depois a entrada.', v_e.lote, v_n;
  end if;

  select * into v_p from produtos where id = v_e.produto_id;

  insert into exclusoes (tipo, registro_id, dados, motivo, usuario)
  values ('entrada', v_e.id,
          to_jsonb(v_e) || jsonb_build_object('produto', v_p.nome, 'codigo', v_p.codigo),
          trim(p_motivo), p_usuario);

  perform set_config('siscof.exclusao_autorizada', 'sim', true);
  delete from entradas where id = v_e.id;
  perform set_config('siscof.exclusao_autorizada', 'nao', true);
end $$;

-- ---------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------
alter table exclusoes enable row level security;
revoke all on exclusoes from anon, authenticated;
grant all on exclusoes to service_role;

revoke execute on function excluir_saida(uuid, text, text)   from public, anon, authenticated;
revoke execute on function excluir_entrada(uuid, text, text) from public, anon, authenticated;
grant execute on function excluir_saida(uuid, text, text)   to service_role;
grant execute on function excluir_entrada(uuid, text, text) to service_role;
