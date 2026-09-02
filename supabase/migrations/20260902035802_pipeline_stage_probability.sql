alter table pipeline_stages
  add column probability integer
  check (probability is null or (probability between 0 and 100));
