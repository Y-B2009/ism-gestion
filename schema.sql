CREATE TABLE IF NOT EXISTS users(id serial PRIMARY KEY,email text UNIQUE NOT NULL,password text NOT NULL,role text NOT NULL CHECK(role IN('admin','direction','assistant','commercial')));
CREATE TABLE IF NOT EXISTS sessions(token text PRIMARY KEY,user_id int REFERENCES users ON DELETE CASCADE,expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS participants(id serial PRIMARY KEY,nom text NOT NULL,prenom text NOT NULL,naissance date,email text,telephone text,entreprise text,ville text,pays text);
CREATE UNIQUE INDEX IF NOT EXISTS p_email ON participants(lower(email));
CREATE TABLE IF NOT EXISTS activity_logs(id serial PRIMARY KEY,user_id int,action text,at timestamptz DEFAULT now());
