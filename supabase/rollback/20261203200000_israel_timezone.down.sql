-- Back to the server default (UTC) for new connections.
do $$
begin
  execute format('alter database %I reset timezone', current_database());
end $$;
reset timezone;
