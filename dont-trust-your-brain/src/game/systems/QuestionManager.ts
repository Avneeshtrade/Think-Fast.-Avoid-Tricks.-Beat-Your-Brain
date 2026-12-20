/**
 * Question selection runs on the backend (it owns the question bank in PostgreSQL).
 * The implementation lives in /shared so it can be unit-tested and reused.
 */
export * from '../../../shared/questionSelection';
