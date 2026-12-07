-- Recette LOCALE uniquement : un modèle avec schéma et un modèle sans schéma.
do $$
declare
  c uuid := '6f1d6a3e-0000-4000-8000-000000000001';
  me uuid := (select id from auth.users where email = 'coach.test@yfc.test');
  dg uuid; ex1 uuid; ex2 uuid;
begin
  insert into public.tactical_diagrams (club_id, title, data, created_by)
  values (c, 'Conservation 6c2 (recette)', $j${"v": 1, "pitch": {"kind": "blank", "style": "grass"}, "items": [{"id": "edx", "type": "zone", "shape": "rect", "x": 280, "y": 110, "w": 440, "h": 440, "color": "#ffffff", "hatch": false}, {"id": "edy", "type": "cone", "x": 280, "y": 110}, {"id": "edz", "type": "cone", "x": 720, "y": 110}, {"id": "ee0", "type": "cone", "x": 280, "y": 550}, {"id": "ee1", "type": "cone", "x": 720, "y": 550}, {"id": "ee2", "type": "dim", "from": {"x": 280, "y": 585}, "to": {"x": 720, "y": 585}, "label": "15 m"}, {"id": "ee3", "type": "player", "x": 400, "y": 110, "team": "a", "label": "1"}, {"id": "ee4", "type": "player", "x": 620, "y": 110, "team": "a", "label": "2"}, {"id": "ee5", "type": "player", "x": 720, "y": 260, "team": "a", "label": "3"}, {"id": "ee6", "type": "player", "x": 720, "y": 440, "team": "a", "label": "4"}, {"id": "ee7", "type": "player", "x": 500, "y": 550, "team": "a", "label": "5"}, {"id": "ee8", "type": "player", "x": 280, "y": 330, "team": "a", "label": "6"}, {"id": "ee9", "type": "player", "x": 460, "y": 250, "team": "b", "label": "1"}, {"id": "eea", "type": "player", "x": 560, "y": 330, "team": "b", "label": "2"}, {"id": "eeb", "type": "player", "x": 450, "y": 420, "team": "b", "label": "3"}, {"id": "eec", "type": "player", "x": 860, "y": 330, "team": "c", "label": "C"}, {"id": "eed", "type": "ball", "x": 292, "y": 342}, {"id": "eee", "type": "arrow", "kind": "pass", "from": {"x": 280, "y": 330}, "to": {"x": 390, "y": 120}, "ctrl": null}, {"id": "eef", "type": "arrow", "kind": "pass", "from": {"x": 400, "y": 110}, "to": {"x": 610, "y": 115}, "ctrl": null}, {"id": "eeg", "type": "arrow", "kind": "pass", "from": {"x": 620, "y": 110}, "to": {"x": 715, "y": 250}, "ctrl": null}, {"id": "eeh", "type": "arrow", "kind": "run", "from": {"x": 400, "y": 110}, "to": {"x": 520, "y": 200}, "ctrl": {"x": 480, "y": 130}}, {"id": "eei", "type": "arrow", "kind": "pass", "from": {"x": 720, "y": 260}, "to": {"x": 850, "y": 325}, "ctrl": null}, {"id": "eej", "type": "text", "x": 250, "y": 70, "text": "5 à 8 passes puis passe à la joueuse cible (C)", "size": 22, "color": "#ffffff"}, {"id": "eek", "type": "text", "x": 30, "y": 330, "text": "2 touches puis 1 touche", "size": 18, "color": "#ffffff"}], "frames": [{"id": "eel", "pos": {}}]}$j$::jsonb, me) returning id into dg;
  insert into public.exercises (club_id, title, category, objective, organisation, instructions, coaching_points, success_criteria, dimensions, players_count, equipment, diagram_id, created_by)
  values (c, 'Conservation 6c2 avec joueuse cible', 'technique_offensive', 'Conserver le ballon collectivement.', '6 contre 2 dans un carré.', '5 à 8 passes avant la cible.', 'Prendre l''information avant de recevoir.', 'Cible trouvée 1 fois sur 2.', '15 x 15 m', 'Groupes de 8', 'Plots, ballons', dg, me) returning id into ex1;
  insert into public.exercises (club_id, title, category, objective, created_by)
  values (c, 'Étirements (recette)', 'coordination', 'Revenir au calme.', me) returning id into ex2;
  insert into public.session_templates (club_id, name, description, payload, created_by) values
  (c, 'J-4 — Conservation (recette)', 'Échauffement puis conservation.', jsonb_build_object(
    'session', jsonb_build_object('starts_at', '06:30:00', 'ends_at', '08:30:00', 'theme', 'Conservation du ballon', 'sub_theme', 'Finition devant le but',
      'main_objective', 'Conserver puis finir.', 'specific_objectives', jsonb_build_array('Prendre l''information', 'Frapper au but'), 'intensity', 'moderee', 'planned_rpe', 5, 'location', 'Terrain'),
    'phases', jsonb_build_array(
      jsonb_build_object('title', 'Échauffement', 'block', 'echauffement', 'duration_min', null, 'notes', null,
        'items', jsonb_build_array(jsonb_build_object('exercise_id', ex1, 'block', 'echauffement', 'duration_min', 10, 'series', 2, 'recovery_sec', 60, 'notes', 'Deux touches puis une.'))),
      jsonb_build_object('title', 'Retour au calme', 'block', 'retour_au_calme', 'duration_min', null, 'notes', null,
        'items', jsonb_build_array(jsonb_build_object('exercise_id', ex2, 'block', 'retour_au_calme', 'duration_min', 10, 'series', 1)))),
    'equipment', jsonb_build_array(jsonb_build_object('item', 'Ballons', 'quantity', 20))), me),
  (c, 'Modèle sans schéma (recette)', null, jsonb_build_object('session', jsonb_build_object('theme', 'Récupération'),
    'phases', jsonb_build_array(jsonb_build_object('title', 'Retour au calme', 'block', 'retour_au_calme', 'duration_min', null, 'notes', null,
      'items', jsonb_build_array(jsonb_build_object('exercise_id', ex2, 'block', 'retour_au_calme', 'duration_min', 15, 'series', 1)))), 'equipment', '[]'::jsonb), me);
end $$;
