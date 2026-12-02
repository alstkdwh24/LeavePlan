import React, {useState} from 'react';
import './SignupPage.css';
import {API_BASE_URL} from '../../config/api';

interface SignupPageProps {
    onLoginClick?: () => void;
}

interface FormState {
    userId: string;
    password: string;
    passwordConfirm: string;
    name: string;
    phone: string;
    gender: string;
    age: string;
    agree: boolean;
}

const SignupPage: React.FC<SignupPageProps> = ({onLoginClick}) => {
    const [form, setForm] = useState<FormState>({
        userId: '',
        password: '',
        passwordConfirm: '',
        name: '',
        phone: '',
        gender: '',
        age: '',
        agree: false,
    });
    const [errorMsg, setErrorMsg] = useState('');

    const onChange = (field: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => {
        setForm(prev => ({...prev, [field]: e.target.value}));
    };

    const setGender = (g: string) => () => {
        setForm(prev => ({...prev, gender: g}));
    };

    const onToggleAgree = (e: React.ChangeEvent<HTMLInputElement>) => {
        setForm(prev => ({...prev, agree: e.target.checked}));
    };
    // 값 유용성
     const isFormValid =
            form.userId.includes('@') &&
            form.password.length >= 8 &&
            form.password === form.passwordConfirm &&
            !!form.name &&
            !!form.phone &&
            !!form.gender &&
            !!form.age &&
            form.agree;

    const handleSubmit = async (e: React.FormEvent) => {


        e.preventDefault();
        if (!form.userId || !form.password || !form.passwordConfirm || !form.name || !form.phone || !form.gender || !form.age) {
            setErrorMsg('모든 항목을 입력해주세요.');
            return;
        }
        if (form.password.length < 8) {
            setErrorMsg('비밀번호는 8자 이상이어야 합니다.');
            return;
        }
        if (form.password !== form.passwordConfirm) {
            setErrorMsg('비밀번호가 일치하지 않습니다.');
            return;
        }
        if (!form.userId.includes('@')) {
            setErrorMsg('올바른 이메일 형식이 아닙니다.')
        }
        if (!form.agree) {
            setErrorMsg('이용약관에 동의해주세요.');
            return;
        }
        setErrorMsg('');

        try {
            const res = await fetch(`${API_BASE_URL}/auth/register`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    member_id: form.userId,
                    name: form.name,
                    password: form.password,
                    phone: form.phone,
                    gender: form.gender,
                    age: Number(form.age),
                }),
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.detail || '회원가입에 실패했습니다.');
            }

            alert('회원가입이 완료되었습니다. 로그인해주세요.');
            onLoginClick?.();
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : '회원가입 중 오류가 발생했습니다.');
        }
    };

    return (
        <div className="signup-page">
            <div className="signup-content">
                <div className="signup-card">
                    <h2 className="signup-title">회원가입</h2>
                    <p className="signup-subtitle">몇 가지 정보만 입력하면 바로 시작할 수 있어요.</p>

                    <form onSubmit={handleSubmit} className="signup-form">
                        <div className="signup-field">
                            <label>아이디</label>
                            <input
                                type="email"
                                value={form.userId}
                                onChange={onChange('userId')}
                                placeholder="example@email.com"
                            />
                        </div>

                        <div className="signup-row">
                            <div className="signup-field">
                                <label>비밀번호</label>
                                <input
                                    type="password"
                                    value={form.password}
                                    onChange={onChange('password')}
                                    placeholder="8자 이상"
                                />
                            </div>
                            <div className="signup-field">
                                <label>비밀번호 확인</label>
                                <input
                                    type="password"
                                    value={form.passwordConfirm}
                                    onChange={onChange('passwordConfirm')}
                                    placeholder="다시 입력"
                                />
                            </div>
                        </div>

                        <div className="signup-field">
                            <label>이름</label>
                            <input
                                type="text"
                                value={form.name}
                                onChange={onChange('name')}
                                placeholder="홍길동"
                            />
                        </div>

                        <div className="signup-field">
                            <label>연락처</label>
                            <input
                                type="tel"
                                value={form.phone}
                                onChange={onChange('phone')}
                                placeholder="010-0000-0000"
                            />
                        </div>

                        <div className="signup-row">
                            <div className="signup-field">
                                <label>성별</label>
                                <div className="signup-gender-group">
                                    <button
                                        type="button"
                                        className={`signup-gender-btn ${form.gender === 'male' ? 'active' : ''}`}
                                        onClick={setGender('male')}
                                    >
                                        남성
                                    </button>
                                    <button
                                        type="button"
                                        className={`signup-gender-btn ${form.gender === 'female' ? 'active' : ''}`}
                                        onClick={setGender('female')}
                                    >
                                        여성
                                    </button>
                                </div>
                            </div>
                            <div className="signup-field signup-age">
                                <label>나이</label>
                                <input
                                    type="number"
                                    value={form.age}
                                    onChange={onChange('age')}
                                    placeholder="예: 28"
                                />
                            </div>
                        </div>

                        {errorMsg && <p className="signup-error">{errorMsg}</p>}

                        <label className="signup-agree">
                            <input type="checkbox" checked={form.agree} onChange={onToggleAgree}/>
                            <span>이용약관 및 개인정보처리방침에 동의합니다.</span>
                        </label>

                        <button type="submit" className="signup-submit" disabled={!isFormValid}>회원가입</button>
                    </form>

                    <button className="signup-google">
                        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path
                                d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
                                fill="#4285F4"/>
                            <path
                                d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
                                fill="#34A853"/>
                            <path
                                d="M3.964 10.707A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.707V4.961H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.039l3.007-2.332z"
                                fill="#FBBC05"/>
                            <path
                                d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.96L3.964 7.293C4.672 5.163 6.656 3.58 9 3.58z"
                                fill="#EA4335"/>
                        </svg>
                        Google로 계속하기
                    </button>

                    <p className="signup-login-link">
                        이미 계정이 있나요? <button type="button" onClick={onLoginClick}>로그인</button>
                    </p>
                </div>
            </div>
        </div>
    );
};

export default SignupPage;
