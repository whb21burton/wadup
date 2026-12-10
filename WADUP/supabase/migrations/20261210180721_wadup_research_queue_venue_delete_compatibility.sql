alter table wadup_private.venue_research_attempts
  drop constraint venue_research_attempts_job_id_fkey,
  add constraint venue_research_attempts_job_id_fkey foreign key(job_id)
    references wadup_private.venue_research_jobs(id) on delete cascade;
