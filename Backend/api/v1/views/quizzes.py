from flask import request, jsonify, make_response
from flask_jwt_extended import jwt_required, get_jwt_identity
from models import storage
from models.quiz import Quiz, QuizResult, Quize
from models.session import Sessions
from models.course import Courses
from models.user import User
from api.v1.views import app_views
from api.v1.utils.roles import role_required, session_access_required
from api.v1.utils.webhook_dispatcher import dispatch_quiz_webhook
from datetime import datetime
import csv
import hmac
import io
import json
import os
import uuid

SERVICE_SECRET = (os.getenv('COURSEPASS_SERVICE_SECRET') or '').strip()


def _derive_university_code(course_id: str, course_obj=None) -> str:
    if course_obj and getattr(course_obj, 'university_id', None):
        return str(course_obj.university_id).strip()
    raw = str(course_id or '').strip()
    if '-' in raw:
        return raw.split('-', 1)[0].strip().upper()
    return 'ALL'


def _normalize_mcq_question(
    raw_q: dict,
    default_course_id: str,
    default_uni: str,
    default_topic: str,
    default_year: str,
    order_index: int = 0,
) -> dict:
    """
    Normalize a raw question dict (from manual form or CSV row) to strictly follow
    the `quizes` table model (MCQ only):
      - id
      - courseID
      - university_code
      - questionText
      - correct_answer
      - incorrect_answers (list of 3 strings)
      - topic
      - year
      - explanation
      - questionType ('mcq')
    """
    if not isinstance(raw_q, dict):
        return None

    lower_map = {str(k).strip().lower(): v for k, v in raw_q.items() if k is not None}

    def _get(*keys, default=''):
        for k in keys:
            if k in raw_q and raw_q[k] is not None and str(raw_q[k]).strip() != '':
                return raw_q[k]
            lk = k.lower()
            if lk in lower_map and lower_map[lk] is not None and str(lower_map[lk]).strip() != '':
                return lower_map[lk]
        return default

    question_text = str(
        _get('questionText', 'question_text', 'question', 'prompt', 'stem', default='')
    ).strip()
    if not question_text:
        return None

    correct_answer = str(
        _get('correct_answer', 'correctAnswer', 'correct_option', 'correctOption', 'answer', default='')
    ).strip()

    raw_incorrect = _get('incorrect_answers', 'incorrectAnswers', 'distractors', default=None)
    incorrect_answers = []

    if isinstance(raw_incorrect, list):
        incorrect_answers = [str(x).strip() for x in raw_incorrect if str(x).strip()]
    elif isinstance(raw_incorrect, str) and raw_incorrect.strip():
        txt = raw_incorrect.strip()
        if txt.startswith('['):
            try:
                parsed = json.loads(txt)
                if isinstance(parsed, list):
                    incorrect_answers = [str(x).strip() for x in parsed if str(x).strip()]
            except Exception:
                pass
        if not incorrect_answers:
            sep = '|' if '|' in txt else (';' if ';' in txt else ',')
            incorrect_answers = [p.strip() for p in txt.split(sep) if p.strip()]

    # Support individual incorrect_answer_1, incorrect_answer_2, incorrect_answer_3 columns
    if not incorrect_answers:
        for k in (
            'incorrect_answer_1', 'incorrect_1', 'wrong_1', 'distractor_1',
            'incorrect_answer_2', 'incorrect_2', 'wrong_2', 'distractor_2',
            'incorrect_answer_3', 'incorrect_3', 'wrong_3', 'distractor_3',
        ):
            val = str(_get(k, default='')).strip()
            if val and val not in incorrect_answers:
                incorrect_answers.append(val)

    # Support option_a, option_b, option_c, option_d + correct_option ('A'/'B'/'C'/'D' or text)
    opt_a = str(_get('option_a', 'optiona', 'a', default='')).strip()
    opt_b = str(_get('option_b', 'optionb', 'b', default='')).strip()
    opt_c = str(_get('option_c', 'optionc', 'c', default='')).strip()
    opt_d = str(_get('option_d', 'optiond', 'd', default='')).strip()
    letter_map = {'A': opt_a, 'B': opt_b, 'C': opt_c, 'D': opt_d}
    has_letter_options = any(bool(v) for v in letter_map.values())

    if has_letter_options and (not incorrect_answers or correct_answer.upper() in ('A', 'B', 'C', 'D')):
        ans_upper = correct_answer.upper().replace('OPTION ', '').strip()
        if ans_upper in letter_map and letter_map[ans_upper]:
            resolved_correct = letter_map[ans_upper]
            incorrect_answers = [v for k, v in letter_map.items() if k != ans_upper and v]
            correct_answer = resolved_correct
        else:
            all_letter_vals = [v for v in letter_map.values() if v]
            if not correct_answer and all_letter_vals:
                correct_answer = all_letter_vals[0]
            incorrect_answers = [v for v in all_letter_vals if v != correct_answer]

    # Support `options` list if provided
    raw_options = _get('options', default=None)
    if isinstance(raw_options, list) and raw_options and not incorrect_answers:
        clean_opts = [str(o).strip() for o in raw_options if str(o).strip()]
        if not correct_answer and clean_opts:
            correct_answer = clean_opts[0]
        elif correct_answer.upper() in ('A', 'B', 'C', 'D'):
            idx = {'A': 0, 'B': 1, 'C': 2, 'D': 3}[correct_answer.upper()]
            if idx < len(clean_opts):
                correct_answer = clean_opts[idx]
        incorrect_answers = [o for o in clean_opts if o != correct_answer]

    if not correct_answer or not incorrect_answers:
        return None

    explanation = str(_get('explanation', 'rationale', default='')).strip()
    topic = str(_get('topic', default=default_topic or 'General')).strip() or (default_topic or 'General')
    year = str(_get('year', default=default_year or '2025/2026')).strip() or (default_year or '2025/2026')
    course_id = str(_get('courseID', 'course_id', default=default_course_id)).strip() or default_course_id
    uni_code = str(_get('university_code', 'uni', default=default_uni)).strip() or default_uni
    q_id = str(_get('id', default='')).strip() or str(uuid.uuid4())

    options_all = [correct_answer] + [o for o in incorrect_answers if o != correct_answer]

    return {
        "id": q_id,
        "order_index": int(raw_q.get("order_index", order_index)),
        "courseID": course_id,
        "university_code": uni_code,
        "questionType": "mcq",
        "questionText": question_text,
        "question_text": question_text,
        "correct_answer": correct_answer,
        "correct_option": correct_answer,
        "incorrect_answers": incorrect_answers[:3],
        "options": options_all[:4],
        "explanation": explanation,
        "topic": topic,
        "year": year,
        "points": float(raw_q.get("points", 1.0) or 1.0),
    }


def _parse_csv_to_mcq_questions(
    csv_text: str,
    default_course_id: str,
    default_uni: str,
    default_topic: str,
    default_year: str,
) -> list:
    """Parse CSV text into a list of normalized MCQ questions following the `quizes` table model."""
    if not csv_text or not str(csv_text).strip():
        return []

    cleaned = str(csv_text).lstrip('\ufeff').strip()
    reader = csv.DictReader(io.StringIO(cleaned))
    questions = []
    for idx, row in enumerate(reader):
        norm = _normalize_mcq_question(
            row,
            default_course_id=default_course_id,
            default_uni=default_uni,
            default_topic=default_topic,
            default_year=default_year,
            order_index=idx,
        )
        if norm:
            questions.append(norm)
    return questions


@app_views.route('/lecturer/sessions/<session_id>/quizzes', methods=['GET'], strict_slashes=False)
@jwt_required()
def get_quizzes(session_id):
    """Get all quizzes for a session, including MCQ questions in `quizes` model format."""
    ses_db = storage._DBStorage__session
    quizzes = ses_db.query(Quiz).filter_by(session_id=session_id).order_by(Quiz.created_at.desc()).all()
    payload = []
    for quiz in quizzes:
        q_list = quiz.questions if isinstance(quiz.questions, list) else []
        subs_count = ses_db.query(QuizResult).filter_by(quiz_id=quiz.id).count()
        payload.append({
            "id": quiz.id,
            "session_id": quiz.session_id,
            "courseID": quiz.courseID,
            "university_code": quiz.university_code,
            "title": quiz.title,
            "topic": quiz.topic or quiz.title,
            "year": quiz.year or "2025/2026",
            "scheduled_at": quiz.scheduled_at.isoformat() if quiz.scheduled_at else None,
            "duration_minutes": quiz.duration_minutes or 30,
            "is_graded": bool(quiz.is_graded),
            "mode": "graded" if quiz.is_graded else "practice",
            "status": quiz.status or "scheduled",
            "questions": q_list,
            "question_count": len(q_list),
            "total_marks": len(q_list),
            "submissions_count": subs_count,
            "created_at": quiz.created_at.isoformat() if quiz.created_at else None,
        })
    return jsonify(payload), 200


@app_views.route('/lecturer/sessions/<session_id>/quizzes/parse-csv', methods=['POST'], strict_slashes=False)
@jwt_required()
@role_required('lecturer', 'admin')
@session_access_required
def parse_quiz_csv(session_id):
    """
    Parse an uploaded CSV file or `csv_text` string and automatically convert rows
    into MCQ quiz questions following the `quizes` table model.
    """
    session_obj = storage.get_id(Sessions, session_id)
    if not session_obj:
        return make_response(jsonify({"error": "Session not found"}), 404)

    course = storage._DBStorage__session.query(Courses).filter_by(courseID=session_obj.courseID).first()
    default_course_id = session_obj.courseID
    default_uni = _derive_university_code(default_course_id, course)
    default_year = session_obj.session_name or "2025/2026"
    default_topic = "General"

    csv_text = ""
    if 'file' in request.files:
        uploaded = request.files['file']
        csv_text = uploaded.read().decode('utf-8-sig', errors='replace')
        default_topic = request.form.get('topic') or default_topic
        default_year = request.form.get('year') or default_year
    else:
        data = request.get_json(silent=True) or {}
        csv_text = data.get('csv_text') or data.get('csv') or ""
        default_topic = data.get('topic') or default_topic
        default_year = data.get('year') or default_year

    questions = _parse_csv_to_mcq_questions(
        csv_text=csv_text,
        default_course_id=default_course_id,
        default_uni=default_uni,
        default_topic=default_topic,
        default_year=default_year,
    )

    if not questions:
        return make_response(jsonify({
            "error": "No valid MCQ questions found in CSV. Expected columns such as: questionText, correct_answer, incorrect_answer_1, incorrect_answer_2, incorrect_answer_3, explanation, topic, year (or question, option_a, option_b, option_c, option_d, correct_option)."
        }), 400)

    return jsonify({
        "message": f"Successfully converted {len(questions)} MCQ questions from CSV.",
        "count": len(questions),
        "courseID": default_course_id,
        "university_code": default_uni,
        "questions": questions,
    }), 200


@app_views.route('/lecturer/sessions/<session_id>/quizzes', methods=['POST'], strict_slashes=False)
@jwt_required()
@role_required('lecturer', 'admin')
@session_access_required
def create_quiz(session_id):
    """
    Create a new MCQ-only lecturer quiz (from manual MCQ inputs and/or CSV upload),
    persist each question following the `quizes` table model, and sync to CoursePass.
    """
    session_obj = storage.get_id(Sessions, session_id)
    if not session_obj:
        return make_response(jsonify({"error": "Session not found"}), 404)

    ses_db = storage._DBStorage__session
    course = ses_db.query(Courses).filter_by(courseID=session_obj.courseID).first()
    default_course_id = session_obj.courseID
    default_uni = _derive_university_code(default_course_id, course)

    # Support both JSON payload and multipart/form-data (with CSV file)
    if request.content_type and 'multipart/form-data' in request.content_type:
        data = request.form.to_dict()
        if 'questions' in data and isinstance(data['questions'], str):
            try:
                data['questions'] = json.loads(data['questions'])
            except Exception:
                data['questions'] = []
        if 'file' in request.files:
            data['csv_text'] = request.files['file'].read().decode('utf-8-sig', errors='replace')
    else:
        data = request.get_json(silent=True) or {}

    title = str(data.get('title') or '').strip()
    if not title:
        return make_response(jsonify({"error": "Quiz title is required"}), 400)

    topic = str(data.get('topic') or title).strip()
    year = str(data.get('year') or session_obj.session_name or '2025/2026').strip()
    university_code = str(data.get('university_code') or default_uni).strip()
    duration_minutes = int(data.get('duration_minutes') or 30)

    is_graded = data.get('is_graded', True)
    if isinstance(is_graded, str):
        is_graded = is_graded.lower() not in ('false', '0', 'practice', 'ungraded')
    elif 'mode' in data:
        is_graded = str(data.get('mode')).lower() != 'practice'

    raw_questions = data.get('questions') if isinstance(data.get('questions'), list) else []
    normalized_questions = []

    for idx, rq in enumerate(raw_questions):
        norm = _normalize_mcq_question(
            rq,
            default_course_id=default_course_id,
            default_uni=university_code,
            default_topic=topic,
            default_year=year,
            order_index=idx,
        )
        if norm:
            normalized_questions.append(norm)

    # Also append any questions parsed from `csv_text` if provided
    csv_text = data.get('csv_text') or data.get('csv')
    if csv_text:
        csv_questions = _parse_csv_to_mcq_questions(
            csv_text=csv_text,
            default_course_id=default_course_id,
            default_uni=university_code,
            default_topic=topic,
            default_year=year,
        )
        for cq in csv_questions:
            cq['order_index'] = len(normalized_questions)
            normalized_questions.append(cq)

    if not normalized_questions:
        return make_response(jsonify({
            "error": "Please add at least one MCQ question (with questionText, correct_answer, and incorrect_answers) or upload a valid CSV file."
        }), 400)

    new_quiz = Quiz(
        session_id=session_id,
        courseID=default_course_id,
        university_code=university_code,
        title=title,
        topic=topic,
        year=year,
        duration_minutes=duration_minutes,
        is_graded=bool(is_graded),
        status='scheduled',
        questions=normalized_questions,
    )

    if data.get('scheduled_at'):
        try:
            new_quiz.scheduled_at = datetime.fromisoformat(str(data['scheduled_at']).replace('Z', '+00:00'))
        except Exception:
            new_quiz.scheduled_at = datetime.utcnow()
    else:
        new_quiz.scheduled_at = datetime.utcnow()

    storage.new(new_quiz)

    # Also persist each MCQ question into the `quizes` table model (`Quize`)
    for q in normalized_questions:
        quize_row = Quize(
            id=q['id'],
            courseID=q['courseID'],
            university_code=q['university_code'],
            questionText=q['questionText'],
            correct_answer=q['correct_answer'],
            topic=q['topic'],
            year=q['year'],
            incorrect_answers=q['incorrect_answers'],
            explanation=q.get('explanation', ''),
            questionType='mcq',
        )
        storage.new(quize_row)

    storage.save()

    # Dispatch real-time webhook to CoursePass with all MCQ questions in `quizes` model format
    scheduled_iso = new_quiz.scheduled_at.isoformat() if new_quiz.scheduled_at else datetime.utcnow().isoformat()
    dispatch_quiz_webhook(
        course_id=default_course_id,
        quiz_id=new_quiz.id,
        title=new_quiz.title,
        scheduled_at=scheduled_iso,
        duration_minutes=new_quiz.duration_minutes,
        is_graded=new_quiz.is_graded,
        questions=normalized_questions,
        topic=topic,
        year=year,
        university_code=university_code,
        description=str(data.get('description') or f"{len(normalized_questions)} MCQ Questions • Exam Mode"),
    )

    return jsonify({
        "message": f"Quiz created with {len(normalized_questions)} MCQ questions and synced to CoursePass.",
        "id": new_quiz.id,
        "courseID": default_course_id,
        "university_code": university_code,
        "title": new_quiz.title,
        "topic": topic,
        "year": year,
        "duration_minutes": new_quiz.duration_minutes,
        "is_graded": new_quiz.is_graded,
        "question_count": len(normalized_questions),
        "questions": normalized_questions,
    }), 201


@app_views.route('/lecturer/sessions/<session_id>/quizzes/<quiz_id>', methods=['DELETE'], strict_slashes=False)
@jwt_required()
@role_required('lecturer', 'admin')
@session_access_required
def delete_session_quiz(session_id, quiz_id):
    quiz = storage.get_id(Quiz, quiz_id)
    if not quiz or quiz.session_id != session_id:
        return make_response(jsonify({"error": "Quiz not found"}), 404)
    storage.delete(quiz)
    storage.save()
    return jsonify({"message": "Quiz deleted"}), 200


@app_views.route('/integrations/coursepass/quiz-results', methods=['POST'], strict_slashes=False)
# CoursePass (Django) posts quiz submissions here:
#   {FACEPASS_API_BASE_URL}/api/v1/coursepass/quizzes/submissions/
# Keep both paths bound to the same handler so either client shape works.
@app_views.route('/coursepass/quizzes/submissions', methods=['POST'], strict_slashes=False)
def sync_quiz_results():
    """Inbound endpoint: Sync student quiz grades from CoursePass."""
    api_key = (
        request.headers.get('X-API-Key')
        or request.headers.get('X-FacePass-Api-Key')
        or ''
    ).strip()
    auth_header = request.headers.get('Authorization', '').strip()
    bearer_key = auth_header[7:].strip() if auth_header.lower().startswith('bearer ') else ''

    valid_secrets = [s for s in (SERVICE_SECRET, os.getenv('FACEPASS_S2S_API_KEY', '').strip()) if s]
    provided = [k for k in (api_key, bearer_key) if k]
    if not valid_secrets or not provided or not any(
        hmac.compare_digest(secret, candidate)
        for secret in valid_secrets
        for candidate in provided
    ):
        return make_response(jsonify({"error": "Unauthorized service request"}), 401)

    data = request.get_json(silent=True) or {}
    quiz_id = data.get('quiz_id') or data.get('facepass_quiz_id')
    student_id = data.get('student_id') or data.get('user_id')
    if not quiz_id or not student_id or 'score' not in data:
        return make_response(jsonify({"error": "Missing required fields"}), 400)

    score = int(round(float(data['score'])))
    total_score = int(round(float(data.get('total_score') or data.get('max_score') or 100)))

    quiz = storage.get_id(Quiz, quiz_id)
    if not quiz:
        return make_response(jsonify({"error": "Quiz not found"}), 404)

    result = storage._DBStorage__session.query(QuizResult).filter_by(
        quiz_id=quiz_id, user_id=student_id
    ).first()

    if result:
        result.score = score
        result.total_score = total_score
    else:
        result = QuizResult(quiz_id=quiz_id, user_id=student_id, score=score, total_score=total_score)
        storage.new(result)

    storage.save()
    return jsonify({"message": "Quiz result synced successfully"}), 200


@app_views.route('/lecturer/sessions/<session_id>/quizzes/<quiz_id>/analytics', methods=['GET'], strict_slashes=False)
@jwt_required()
@role_required('lecturer', 'admin')
@session_access_required
def quiz_analytics(session_id, quiz_id):
    quiz = storage.get_id(Quiz, quiz_id)
    if not quiz or quiz.session_id != session_id:
        return make_response(jsonify({"error": "Quiz not found"}), 404)

    results = storage._DBStorage__session.query(QuizResult).filter_by(quiz_id=quiz_id).all()
    percentages = [
        round((r.score / r.total_score) * 100, 1) if (r.total_score and r.total_score > 0) else float(r.score)
        for r in results
    ]

    avg_score = round(sum(percentages) / len(percentages), 1) if percentages else 0
    highest_score = max(percentages) if percentages else 0
    lowest_score = min(percentages) if percentages else 0

    detailed_results = []
    for r in results:
        student = storage.get_id(User, r.user_id)
        detailed_results.append({
            "id": r.id,
            "student_id": r.user_id,
            "student_name": student.name if student else "Student",
            "matric": student.matric if (student and student.matric) else "N/A",
            "score": r.score,
            "max_score": r.total_score,
            "total_score": r.total_score,
        })

    return jsonify({
        "quiz_id": quiz.id,
        "quiz_title": quiz.title,
        "question_count": len(quiz.questions) if isinstance(quiz.questions, list) else 0,
        "total_submissions": len(results),
        "average_score": avg_score,
        "metrics": {
            "submissions_count": len(results),
            "average_score": f"{avg_score}%",
            "highest_score": f"{highest_score}%",
            "lowest_score": f"{lowest_score}%",
        },
        "results": detailed_results,
    }), 200
