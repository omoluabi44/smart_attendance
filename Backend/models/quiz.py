#!/usr/bin/env python3
from models.base_model import BaseModel, Base
from sqlalchemy import Column, String, ForeignKey, Boolean, Integer, DateTime, Text, JSON
from sqlalchemy.orm import relationship


class Quize(BaseModel, Base):
    """
    Maps to the 'quizes' table model (MCQ quiz question row).
    Fields:
      - courseID
      - university_code
      - questionText
      - correct_answer
      - topic
      - year
      - incorrect_answers (JSON array of 3 distractors)
      - explanation
      - questionType ('mcq')
    """
    __tablename__ = 'quizes'
    courseID = Column(String(60), nullable=False)
    university_code = Column(String(128), nullable=False, default='')
    questionText = Column(Text, nullable=False)
    correct_answer = Column(String(255), nullable=True)
    topic = Column(String(120), nullable=True)
    year = Column(String(120), nullable=False, default='2025/2026')
    incorrect_answers = Column(JSON, nullable=True, default=list)
    explanation = Column(Text, nullable=True)
    questionType = Column(String(10), nullable=False, default='mcq')


class Quiz(BaseModel, Base):
    __tablename__ = 'quizzes'
    session_id = Column(String(60), ForeignKey('session_year.id', ondelete='CASCADE'), nullable=False)
    courseID = Column(String(60), nullable=True)
    university_code = Column(String(128), nullable=True)
    title = Column(String(255), nullable=False)
    topic = Column(String(120), nullable=True)
    year = Column(String(120), nullable=True)
    scheduled_at = Column(DateTime, nullable=True)
    duration_minutes = Column(Integer, default=30)
    is_graded = Column(Boolean, default=True)
    status = Column(String(50), default='scheduled')  # scheduled, active, completed
    questions = Column(JSON, nullable=True, default=list)  # list of MCQ objects following `quizes` table model

    session = relationship("Sessions", backref="quizzes")
    results = relationship("QuizResult", back_populates="quiz", cascade="all, delete-orphan")


class QuizResult(BaseModel, Base):
    __tablename__ = 'quiz_results'
    quiz_id = Column(String(60), ForeignKey('quizzes.id', ondelete='CASCADE'), nullable=False)
    user_id = Column(String(60), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    score = Column(Integer, nullable=False)
    total_score = Column(Integer, default=100)

    quiz = relationship("Quiz", back_populates="results")
    student = relationship("User")

