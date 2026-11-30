import React, { useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { PDFDocument } from 'pdf-lib';
import styled, { css } from 'styled-components';
import { CustomInput, CustomSelect, CustomTitle } from 'waypay_react_library';

// ==================== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ====================

const formatMoney = (value: string): string => {
  const num = parseFloat(value.replace(/\D/g, '')) || 0;
  return num.toLocaleString('ru-RU');
};

const parseMoney = (value: string): number => {
  return parseFloat(value.replace(/\D/g, '')) || 0;
};

const formatPercentValue = (value: string): string => {
  const sanitized = value.trim().replace(',', '.');
  const number = parseFloat(sanitized);
  if (Number.isNaN(number)) return '0';
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(number);
};

const getRatioPercent = (
  debtValue: string,
  overValue: string,
  kind: 'debt' | 'over',
): number => {
  const debt = parseFloat(debtValue.replace(/\s/g, '')) || 0;
  const over = parseFloat(overValue.replace(/\s/g, '')) || 0;
  const sum = debt + over;
  if (!sum) return 0;
  return kind === 'debt' ? (debt / sum) * 100 : (over / sum) * 100;
};

const getNextMonthDate = () => {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  return date;
};

const roundUp = (value: number, increment: number) => {
  return Math.ceil(value / increment) * increment;
};

const STORAGE_KEY = 'waypay.calculator.form.v1';

type CalculationMode = 'standard' | 'after-initial' | 'month-percent';

interface FormData {
  amount: string;
  months: string;
  initial: string;
  percent: string;
  round: string;
  startDate: string;
  mode: CalculationMode;
}

const getDefaultFormData = (): FormData => ({
  amount: '',
  months: '',
  initial: '',
  percent: '',
  round: '',
  startDate: getNextMonthDate().toISOString().split('T')[0],
  mode: 'standard',
});

const loadStoredFormData = (): FormData => {
  const defaults = getDefaultFormData();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<FormData>;
    return {
      ...defaults,
      amount: typeof parsed.amount === 'string' ? parsed.amount : defaults.amount,
      initial: typeof parsed.initial === 'string' ? parsed.initial : defaults.initial,
      months: typeof parsed.months === 'string' ? parsed.months : defaults.months,
      percent: typeof parsed.percent === 'string' ? parsed.percent : defaults.percent,
      round: defaults.round,
      startDate:
        typeof parsed.startDate === 'string' && parsed.startDate
          ? parsed.startDate
          : defaults.startDate,
      mode: parsed.mode && ['standard', 'after-initial', 'month-percent'].includes(parsed.mode)
        ? parsed.mode
        : defaults.mode,
    };
  } catch {
    return defaults;
  }
};

// ==================== ОСНОВНОЙ КОМПОНЕНТ СТРАНИЦЫ ====================

const CalculatorPage = () => {
  const initialFormData = loadStoredFormData();
  const [selectedMode, setSelectedMode] = useState<CalculationMode>(initialFormData.mode);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  const [isModeMenuOpen, setIsModeMenuOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportFormat, setExportFormat] = useState<'pdf' | 'word'>('pdf');
  const modeButtonRef = useRef<HTMLButtonElement | null>(null);
  const modeMenuRef = useRef<HTMLDivElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);

  const [formData, setFormData] = useState(initialFormData);
  const [displayAmount, setDisplayAmount] = useState(
    initialFormData.amount ? formatMoney(initialFormData.amount) : '',
  );
  const [displayInitial, setDisplayInitial] = useState(
    initialFormData.initial ? formatMoney(initialFormData.initial) : '',
  );
  const [displayInitialPercent, setDisplayInitialPercent] = useState(() => {
    const amount = Number(initialFormData.amount) || 0;
    const initial = Number(initialFormData.initial) || 0;
    return amount > 0 && initial > 0
      ? ((initial / amount) * 100).toFixed(2).replace(/\.?0+$/, '')
      : '';
  });

  const [results, setResults] = useState({
    monthlyPayment: '0',
    totalDebt: '0',
    overpayment: '0',
    totalAmount: '0',
    lastPaymentMonth: '',
  });

  const calculatorMods = [
    { value: 'standard' as CalculationMode, label: 'Стандартный (на всю сумму)' },
    { value: 'after-initial' as CalculationMode, label: 'Надбавка после вычета взноса' },
    { value: 'month-percent' as CalculationMode, label: 'Процент за 1 месяц (x месяцев)' },
  ];
  const roundOptions = [
    { value: '', label: 'Без округления' },
    { value: '50', label: '50 ₽' },
    { value: '100', label: '100 ₽' },
  ];

  // ==================== ОБРАБОТЧИКИ ВВОДА ====================

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Сохраняем все данные, включая выбранный режим
  useEffect(() => {
    try {
      const dataToStore = {
        ...formData,
        mode: selectedMode,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToStore));
    } catch {
      // ignore storage errors (quota, etc.)
    }
  }, [formData, selectedMode]);

  useEffect(() => {
    const inputs = document.querySelectorAll<HTMLInputElement>('input[data-numeric="true"]');
    inputs.forEach(input => {
      input.setAttribute('inputmode', 'numeric');
      input.setAttribute('pattern', '[0-9]*');
    });
  }, [isMobile]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    
    if (name === 'amount') {
      const numericValue = parseMoney(value);
      setDisplayAmount(formatMoney(numericValue.toString()));
      const initial = Number(formData.initial) || 0;
      setDisplayInitialPercent(
        numericValue > 0 && initial > 0
          ? ((initial / numericValue) * 100).toFixed(2).replace(/\.?0+$/, '')
          : '',
      );
      setFormData(prev => ({
        ...prev,
        [name]: numericValue.toString()
      }));
    } else if (name === 'initial') {
      const numericValue = parseMoney(value);
      setDisplayInitial(formatMoney(numericValue.toString()));
      const amount = Number(formData.amount) || 0;
      setDisplayInitialPercent(
        amount > 0 && numericValue > 0
          ? ((numericValue / amount) * 100).toFixed(2).replace(/\.?0+$/, '')
          : '',
      );
      setFormData(prev => ({
        ...prev,
        [name]: numericValue.toString()
      }));
    } else if (name === 'initialPercent') {
      const decimalValue = value.replace(/[^0-9.,]/g, '').replace(',', '.');
      if (decimalValue.split('.')[1]?.length > 2) return;
      const percentValue = Math.min(Number(decimalValue) || 0, 100);
      const amount = Number(formData.amount) || 0;
      const initial = amount * percentValue / 100;
      setDisplayInitialPercent(decimalValue === '' ? '' : String(percentValue));
      setDisplayInitial(initial > 0 ? formatMoney(initial.toFixed(0)) : '');
      setFormData(prev => ({ ...prev, initial: initial.toString() }));
    } else if (name === 'percent') {
      const decimalValue = value.replace(/[^0-9.,]/g, '').replace(',', '.');
      const parts = decimalValue.split('.');
      if (parts.length > 1 && parts[1].length > 2) {
        return;
      }
      setFormData(prev => ({
        ...prev,
        [name]: decimalValue
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: value.replace(/\D/g, '')
      }));
    }
  };

  const handleRoundChange = (value: string) => {
    setFormData(prev => ({
      ...prev,
      round: value,
    }));
  };

  const handleModeChange = (event: { target: { value: CalculationMode } }) => {
    setSelectedMode(event.target.value);
  };

  const handleModeSelect = (mode: CalculationMode) => {
    setSelectedMode(mode);
    setIsModeMenuOpen(false);
  };

  const buildPdfBlob = async () => {
    if (!exportRef.current) return null;

    const canvas = await html2canvas(exportRef.current, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
    });

    const pdfDoc = await PDFDocument.create();
    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const scale = pageWidth / canvas.width;
    const sliceHeightPx = Math.floor(pageHeight / scale);
    let renderedHeight = 0;

    while (renderedHeight < canvas.height) {
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = Math.min(sliceHeightPx, canvas.height - renderedHeight);
      const ctx = sliceCanvas.getContext('2d');
      if (!ctx) break;

      ctx.drawImage(
        canvas,
        0,
        renderedHeight,
        canvas.width,
        sliceCanvas.height,
        0,
        0,
        canvas.width,
        sliceCanvas.height,
      );

      const pngData = sliceCanvas.toDataURL('image/png');
      const pngImage = await pdfDoc.embedPng(pngData);
      const page = pdfDoc.addPage([pageWidth, pageHeight]);
      const scaledHeight = (sliceCanvas.height * pageWidth) / canvas.width;

      page.drawImage(pngImage, {
        x: 0,
        y: pageHeight - scaledHeight,
        width: pageWidth,
        height: scaledHeight,
      });

      renderedHeight += sliceCanvas.height;
    }

    const bytes = await pdfDoc.save();
    const safeBytes = bytes instanceof Uint8Array ? new Uint8Array(bytes) : new Uint8Array(bytes);
    return new Blob([safeBytes], { type: 'application/pdf' });
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportPdf = async () => {
    if (isExporting) return;
    setIsExporting(true);

    try {
      const blob = await buildPdfBlob();
      if (!blob) return;

      const filename = `WayPay-raschet-${new Date()
        .toLocaleDateString('ru-RU')
        .replace(/\./g, '-')}.pdf`;
      const file = new File([blob], filename, { type: 'application/pdf' });

      const isMobileDevice =
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints ?? 0) > 1;

      if (isMobileDevice && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Расчёт рассрочки',
        });
        return;
      }

      downloadBlob(blob, filename);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportWord = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Расчёт рассрочки</title></head><body>
        <h1>Расчёт рассрочки</h1>
        <p><b>Дата формирования:</b> ${new Date().toLocaleDateString('ru-RU')}</p>
        <h2>Входные данные</h2>
        <p><b>Сумма рассрочки:</b> ${displayAmount || '0'} ₽</p>
        <p><b>Первоначальный взнос:</b> ${displayInitial || '0'} ₽ (${displayInitialPercent || '0'}%)</p>
        <p><b>Количество месяцев:</b> ${formData.months || '0'}</p>
        <p><b>Надбавка:</b> ${formData.percent || '0'}%</p>
        <h2>Результаты расчёта</h2>
        <p><b>Общая сумма:</b> ${results.totalAmount} ₽</p>
        <p><b>Сумма долга:</b> ${results.totalDebt} ₽</p>
        <p><b>Ежемесячный платёж:</b> ${results.monthlyPayment} ₽</p>
        <p><b>Переплата:</b> ${results.overpayment} ₽</p>
        <p><b>Последний месяц оплаты:</b> ${results.lastPaymentMonth}</p>
      </body></html>`;
      const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
      downloadBlob(
        blob,
        `WayPay-raschet-${new Date().toLocaleDateString('ru-RU').replace(/\./g, '-')}.doc`,
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleExport = () =>
    exportFormat === 'word' ? handleExportWord() : handleExportPdf();

  const handleReset = () => {
    const defaultForm = getDefaultFormData();
    setFormData({
      amount: '',
      months: isMobile ? '0' : '',
      initial: '',
      percent: '',
      round: '',
      startDate: defaultForm.startDate,
      mode: 'standard',
    });
    setDisplayAmount('');
    setDisplayInitial('');
    setDisplayInitialPercent('');
    setSelectedMode('standard');
  };

  useEffect(() => {
    if (!isModeMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (modeMenuRef.current?.contains(target)) return;
      if (modeButtonRef.current?.contains(target)) return;
      setIsModeMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isModeMenuOpen]);

  // ==================== РАСЧЕТ РЕЗУЛЬТАТОВ ====================

  useEffect(() => {
    const calculateResults = () => {
      const amount = parseFloat(formData.amount) || 0;
      const months = parseFloat(formData.months) || 1;
      const initial = parseFloat(formData.initial) || 0;
      const percent = parseFloat(formData.percent) || 0;
      const round = parseFloat(formData.round);
      const shouldRound = Number.isFinite(round) && round > 0;

      let totalAmount = 0;
      let overpayment = 0;

      switch (selectedMode) {
        case 'standard':
          totalAmount = amount * (1 + percent / 100);
          overpayment = totalAmount - amount;
          break;
          
        case 'after-initial':
          const amountAfterInitial = amount - initial;
          totalAmount = initial + (amountAfterInitial * (1 + percent / 100));
          overpayment = totalAmount - amount;
          break;
          
        case 'month-percent':
          const totalPercent = percent * months;
          totalAmount = amount * (1 + totalPercent / 100);
          overpayment = totalAmount - amount;
          break;
          
        default:
          totalAmount = amount * (1 + percent / 100);
          overpayment = totalAmount - amount;
      }

      const finalTotalAmount = shouldRound ? roundUp(totalAmount, round) : totalAmount;
      const finalOverpayment = shouldRound ? roundUp(overpayment, round) : overpayment;
      const totalDebt = finalTotalAmount - initial;
      const finalTotalDebt = shouldRound ? roundUp(totalDebt, round) : totalDebt;
      const monthlyPayment = finalTotalDebt / months;
      const finalMonthlyPayment = shouldRound ? roundUp(monthlyPayment, round) : monthlyPayment;

      const lastPaymentDate = getNextMonthDate();
      lastPaymentDate.setMonth(lastPaymentDate.getMonth() + months - 1);
      const lastPaymentMonth = lastPaymentDate.toLocaleDateString('ru-RU', {
        month: 'long',
        year: 'numeric'
      });

      setResults({
        monthlyPayment: finalMonthlyPayment.toLocaleString('ru-RU'),
        totalDebt: finalTotalDebt.toLocaleString('ru-RU'),
        overpayment: finalOverpayment.toLocaleString('ru-RU'),
        totalAmount: finalTotalAmount.toLocaleString('ru-RU'),
        lastPaymentMonth,
      });
    };

    calculateResults();
  }, [formData, selectedMode]);

  const percentResult = (() => {
    const sanitizedPercent = formData.percent.trim().replace(',', '.');
    const basePercent = parseFloat(sanitizedPercent);
    if (Number.isNaN(basePercent)) return '0';
    const monthsValue = parseInt(formData.months, 10);
    const totalPercent =
      selectedMode === 'month-percent'
        ? basePercent * (Number.isNaN(monthsValue) ? 0 : monthsValue)
        : basePercent;
    return formatPercentValue(totalPercent.toString());
  })();

  return (
    <PageContainer>
      <ContentWrapper>
        <Header>
          <HeaderLeft>
            <DesktopOnly>
              <DesktopHeaderTitle as="h1">Калькулятор рассрочки</DesktopHeaderTitle>
            </DesktopOnly>
            <MobileTitleWrap>
              <MobileHeaderTitle as="h1">Калькулятор</MobileHeaderTitle>
            </MobileTitleWrap>
          </HeaderLeft>
          <ActionsContainer>
            <DesktopOnly>
              <DesktopActions>
                <SelectWrapper>
                  <CustomSelect
                    value={selectedMode}
                    onChange={handleModeChange}
                    options={calculatorMods}
                    placeholder="Выберите режим расчета"
                    customPlaceholder="Режим расчета"
                  />
                </SelectWrapper>
                <FormatSelect
                  aria-label="Формат документа"
                  value={exportFormat}
                  onChange={event => setExportFormat(event.target.value as 'pdf' | 'word')}
                >
                  <option value="pdf">PDF</option>
                  <option value="word">Word</option>
                </FormatSelect>
                <IconButton
                  type="button"
                  aria-label={`Экспорт в ${exportFormat === 'pdf' ? 'PDF' : 'Word'}`}
                  onClick={handleExport}
                  disabled={isExporting}
                >
                  <IconShare />
                </IconButton>
                <IconButton type="button" aria-label="Сбросить" onClick={handleReset}>
                  <IconRefresh />
                </IconButton>
              </DesktopActions>
            </DesktopOnly>
            <MobileOnly>
              <MobileActions>
                <FormatSelect
                  aria-label="Формат документа"
                  value={exportFormat}
                  onChange={event => setExportFormat(event.target.value as 'pdf' | 'word')}
                >
                  <option value="pdf">PDF</option>
                  <option value="word">Word</option>
                </FormatSelect>
                <IconButton
                  ref={modeButtonRef}
                  type="button"
                  aria-label="Переключить режим"
                  onClick={() => setIsModeMenuOpen(prev => !prev)}
                >
                  <IconTune />
                </IconButton>
                <IconButton
                  type="button"
                  aria-label={`Экспорт в ${exportFormat === 'pdf' ? 'PDF' : 'Word'}`}
                  onClick={handleExport}
                  disabled={isExporting}
                >
                  <IconShare />
                </IconButton>
                <IconButton type="button" aria-label="Сбросить" onClick={handleReset}>
                  <IconRefresh />
                </IconButton>
                {isModeMenuOpen && (
                  <ModeMenu ref={modeMenuRef}>
                    {calculatorMods.map(option => (
                      <ModeMenuItem
                        key={option.value}
                        onClick={() => handleModeSelect(option.value)}
                      >
                        <ModeRadio $active={selectedMode === option.value}>
                          {selectedMode === option.value && <ModeRadioDot />}
                        </ModeRadio>
                        <ModeMenuLabel $active={selectedMode === option.value}>
                          {option.label}
                        </ModeMenuLabel>
                      </ModeMenuItem>
                    ))}
                  </ModeMenu>
                )}
              </MobileActions>
            </MobileOnly>
          </ActionsContainer>
        </Header>

        <MainContent>
          <InputsSection>
            {isMobile ? (
              <>
                <InputGroup>
                  <FloatingField $hasValue={Boolean(displayAmount)}>
                    <FloatingLabel>Сумма рассрочки, ₽</FloatingLabel>
                    <CustomInput
                      name="amount"
                      placeholder="Сумма рассрочки, ₽"
                      data-numeric="true"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={displayAmount}
                      onChange={handleInputChange}
                    />
                  </FloatingField>
                </InputGroup>
                <InputGroup>
                  <FloatingField $hasValue={Boolean(displayInitialPercent)}>
                    <FloatingLabel>Первоначальный взнос, %</FloatingLabel>
                    <CustomInput
                      name="initialPercent"
                      placeholder="Первоначальный взнос, %"
                      data-numeric="true"
                      inputMode="decimal"
                      value={displayInitialPercent}
                      onChange={handleInputChange}
                    />
                  </FloatingField>
                </InputGroup>
                <InputGroup>
                  <FloatingField $hasValue={Boolean(displayInitial)}>
                    <FloatingLabel>Сумма первого взноса, ₽</FloatingLabel>
                    <CustomInput
                      name="initial"
                      placeholder="Сумма первого взноса, ₽"
                      data-numeric="true"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={displayInitial}
                      onChange={handleInputChange}
                    />
                  </FloatingField>
                </InputGroup>
                <InputGroup>
                  <FloatingField $hasValue={Boolean(formData.months)}>
                    <FloatingLabel>Количество месяцев</FloatingLabel>
                    <CustomInput
                      name="months"
                      placeholder="Количество месяцев"
                      data-numeric="true"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={formData.months}
                      onChange={handleInputChange}
                    />
                  </FloatingField>
                </InputGroup>
                <InputRow $compactOnMobile>
                  <InputGroup>
                    <FloatingField $hasValue={Boolean(formData.percent)}>
                      <FloatingLabel>Надбавка, %</FloatingLabel>
                      <CustomInput
                        name="percent"
                        placeholder="Надбавка, %"
                        data-numeric="true"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={formData.percent}
                        onChange={handleInputChange}
                      />
                    </FloatingField>
                  </InputGroup>
                  <InputGroup>
                    <FloatingField $hasValue={Boolean(formData.round)}>
                      <FloatingLabel>Округлять до, ₽</FloatingLabel>
                      <RoundSelect
                        value={formData.round}
                        onChange={(e) => handleRoundChange(String(e.target.value))}
                        options={roundOptions}
                        placeholder="Без округления"
                        customPlaceholder="Без округления"
                      />
                    </FloatingField>
                  </InputGroup>
                </InputRow>
              </>
            ) : (
              <>
                <InputRow>
                  <InputGroup>
                    <FloatingField $hasValue={Boolean(displayAmount)}>
                      <FloatingLabel>Сумма рассрочки, ₽</FloatingLabel>
                      <CustomInput
                        name="amount"
                        placeholder="Сумма рассрочки, ₽"
                        data-numeric="true"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={displayAmount}
                        onChange={handleInputChange}
                      />
                    </FloatingField>
                  </InputGroup>
                  <InputGroup>
                    <FloatingField $hasValue={Boolean(formData.months)}>
                      <FloatingLabel>Количество месяцев</FloatingLabel>
                      <CustomInput
                        name="months"
                        placeholder="Количество месяцев"
                        data-numeric="true"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={formData.months}
                        onChange={handleInputChange}
                      />
                    </FloatingField>
                  </InputGroup>
                </InputRow>

                <InputRow>
                  <InputGroup>
                    <FloatingField $hasValue={Boolean(displayInitialPercent)}>
                      <FloatingLabel>Первоначальный взнос, %</FloatingLabel>
                      <CustomInput
                        name="initialPercent"
                        placeholder="Первоначальный взнос, %"
                        data-numeric="true"
                        inputMode="decimal"
                        value={displayInitialPercent}
                        onChange={handleInputChange}
                      />
                    </FloatingField>
                  </InputGroup>
                  <InputGroup>
                    <FloatingField $hasValue={Boolean(displayInitial)}>
                      <FloatingLabel>Сумма первого взноса, ₽</FloatingLabel>
                      <CustomInput
                        name="initial"
                        placeholder="Сумма первого взноса, ₽"
                        data-numeric="true"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={displayInitial}
                        onChange={handleInputChange}
                      />
                    </FloatingField>
                  </InputGroup>
                </InputRow>

                <InputRow>
                  <InputGroup>
                    <FloatingField $hasValue={Boolean(formData.percent)}>
                      <FloatingLabel>
                        {selectedMode === 'month-percent'
                          ? 'Процент за 1 месяц, %'
                          : 'Надбавка, %'}
                      </FloatingLabel>
                      <CustomInput
                        name="percent"
                        placeholder={
                          selectedMode === 'month-percent'
                            ? 'Процент за 1 месяц, %'
                            : 'Надбавка, %'
                        }
                        data-numeric="true"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={formData.percent}
                        onChange={handleInputChange}
                      />
                    </FloatingField>
                  </InputGroup>
                </InputRow>

                <InputRow $compactOnMobile>
                  <InputGroup>
                    <FloatingField $hasValue={Boolean(formData.round)}>
                      <FloatingLabel>Округлять до, ₽</FloatingLabel>
                      <RoundSelect
                        value={formData.round}
                        onChange={(e) => handleRoundChange(String(e.target.value))}
                        options={roundOptions}
                        placeholder="Без округления"
                        customPlaceholder="Без округления"
                      />
                    </FloatingField>
                  </InputGroup>
                </InputRow>
              </>
            )}
          </InputsSection>

          <ResultsSection>
            <ResultsCard ref={exportRef}>
              <ResultsTitle>Результаты расчёта</ResultsTitle>
              <ResultItem>
                <ResultLabel>Ежемесячный платеж</ResultLabel>
                <ResultValue>{results.monthlyPayment} ₽</ResultValue>
              </ResultItem>
              <ResultItem>
                <ResultLabel>Надбавка %</ResultLabel>
                <ResultValue>{percentResult}%</ResultValue>
              </ResultItem>
              <ResultSpacer />
              <ResultItem>
                <ColorIndicator color="primary" />
                <ResultLabel>Сумма долга</ResultLabel>
                <ResultValue>{results.totalDebt} ₽</ResultValue>
              </ResultItem>
              <ResultItem>
                <ColorIndicator color="secondary" />
                <ResultLabel>Переплата</ResultLabel>
                <ResultValue>{results.overpayment} ₽</ResultValue>
              </ResultItem>
              <ResultItem>
                <ResultLabel>Общая сумма</ResultLabel>
                <ResultValue>{results.totalAmount} ₽</ResultValue>
              </ResultItem>
              <ResultItem $isLast>
                <ResultLabel>Последний месяц оплаты</ResultLabel>
                <ResultValue>
                  {results.lastPaymentMonth && !results.lastPaymentMonth.includes('Invalid') 
                    ? results.lastPaymentMonth 
                    : '—'}
                </ResultValue>
              </ResultItem>
              <RatioBar>
                <RatioDebt
                  $percentage={getRatioPercent(results.totalDebt, results.overpayment, 'debt')}
                />
                <RatioOver
                  $percentage={getRatioPercent(results.totalDebt, results.overpayment, 'over')}
                  $offset={getRatioPercent(results.totalDebt, results.overpayment, 'debt')}
                />
              </RatioBar>
            </ResultsCard>
          </ResultsSection>
        </MainContent>
      </ContentWrapper>
    </PageContainer>
  );
};

// ==================== СТИЛИ ====================

const PageContainer = styled.div`
  min-height: 100vh;
  min-height: 100dvh;
  padding: 12px;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  background: white;

  @media (max-width: 480px) {
    padding: 0;
    background: white;
    min-height: auto;
    height: auto;
  }

  @media (max-width: 768px) {
    padding: 0;
    background: white;
    min-height: auto;
    height: auto;
  }
`;

const ContentWrapper = styled.div`
  max-width: 1200px;
  width: 100%;
  background: white;
  border-radius: 20px;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.1);
  overflow: hidden;

  @media (max-width: 768px) {
    border-radius: 0;
    margin: 0;
    box-shadow: none;
  }
`;

const Header = styled.div`
  padding: 24px;
  background: white;
  border-bottom: 1px solid #e5e7eb;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
  position: relative;

  @media (max-width: 768px) {
    padding: 8px 12px;
    flex-direction: row;
    align-items: center;
    border-bottom: none;
    gap: 8px;
  }

  @media (max-width: 480px) {
    padding: 6px 10px;
    gap: 6px;
  }
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  min-width: 0;
`;

const DesktopHeaderTitle = styled(CustomTitle)`
  margin: 0;
  background: white;
  font-size: 26px;
  font-weight: 700;
  line-height: 1.2;
  color: #111827;

  @media (max-width: 1024px) {
    font-size: 22px;
  }
`;

const MobileHeaderTitle = styled(CustomTitle)`
  margin: 0;
  background: white;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.2;
  color: #111827;

  @media (max-width: 420px) {
    font-size: 16px;
  }
`;

const MobileTitleWrap = styled.div`
  display: none;

  @media (max-width: 768px) {
    display: block;
  }
`;

const ActionsContainer = styled.div`
  display: flex;
  gap: 12px;
  background: white;

  @media (max-width: 768px) {
    width: auto;
    margin-left: auto;
    gap: 6px;
  }
`;

const DesktopActions = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
`;

const SelectWrapper = styled.div`
  min-width: 300px;

  @media (max-width: 768px) {
    min-width: 100%;
    width: 100%;
    
    & > div {
      width: 100%;
    }
  }

  @media (max-width: 480px) {
    min-width: 100%;
  }
`;

const FormatSelect = styled.select`
  height: 36px;
  padding: 0 26px 0 10px;
  border: 1px solid #d9dee5;
  border-radius: 8px;
  background: #fff;
  color: #374151;
  font: inherit;
  cursor: pointer;

  @media (max-width: 768px) {
    width: 70px;
    height: 32px;
    padding-left: 6px;
    font-size: 12px;
  }
`;

const MobileActions = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  position: relative;
`;

const IconButton = styled.button`
  width: 32px;
  height: 32px;
  border: none;
  background: transparent;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #111827;
  cursor: pointer;
`;

const IconTune = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 7H14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path d="M4 17H10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="17" cy="7" r="3" stroke="currentColor" strokeWidth="2" />
    <circle cx="13" cy="17" r="3" stroke="currentColor" strokeWidth="2" />
  </svg>
);

const IconShare = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 4V14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path d="M8 8L12 4L16 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path
      d="M5 14V18C5 19.1046 5.89543 20 7 20H17C18.1046 20 19 19.1046 19 18V14"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

const IconRefresh = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M4 11C4 6.58172 7.58172 3 12 3C15.3137 3 18.1824 4.91667 19.5 7.7"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path d="M20 4V8H16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path
      d="M20 13C20 17.4183 16.4183 21 12 21C8.68629 21 5.81758 19.0833 4.5 16.3"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path d="M4 20V16H8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const ModeMenu = styled.div`
  position: absolute;
  top: 42px;
  right: 0;
  width: 220px;
  background: #ffffff;
  border-radius: 8px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.12);
  padding: 8px 0;
  z-index: 20;
`;

const ModeMenuItem = styled.button`
  width: 100%;
  border: none;
  background: transparent;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
  cursor: pointer;
`;

const ModeRadio = styled.span<{ $active: boolean }>`
  width: 16px;
  height: 16px;
  min-width: 16px;
  min-height: 16px;
  aspect-ratio: 1 / 1;
  border-radius: 50%;
  border: 2px solid ${({ $active }) => ($active ? '#007D88' : '#D1D5DB')};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  line-height: 1;
`;

const ModeRadioDot = styled.span`
  width: 6px;
  height: 6px;
  min-width: 6px;
  min-height: 6px;
  aspect-ratio: 1 / 1;
  border-radius: 50%;
  background: #007d88;
  display: inline-block;
`;

const ModeMenuLabel = styled.span<{ $active: boolean }>`
  font-size: 14px;
  color: ${({ $active }) => ($active ? '#111827' : '#6B7280')};
  line-height: 1.7;
`;

const DesktopOnly = styled.div`
  display: block;

  @media (max-width: 768px) {
    display: none;
  }
`;

const MobileOnly = styled.div`
  display: none;

  @media (max-width: 768px) {
    display: block;
  }
`;

const MainContent = styled.div`
  padding: 24px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  background: white;

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    padding: 12px 12px 16px;
    gap: 12px;
  }

  @media (max-width: 480px) {
    padding: 10px 10px 14px;
    gap: 12px;
  }
`;

const InputsSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 24px;
  background: white;

  @media (max-width: 768px) {
    gap: 14px;
  }
`;

const InputRow = styled.div<{ $compactOnMobile?: boolean }>`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
  background: white;

  @media (max-width: 768px) {
    grid-template-columns: ${props => (props.$compactOnMobile ? '1fr 1fr' : '1fr')};
    gap: 12px;
  }

  @media (max-width: 480px) {
    gap: 12px;
  }
`;

const InputGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: white;
  min-width: 0;

  @media (max-width: 480px) {
    gap: 6px;
  }
`;

const activeFloatingLabelStyles = css`
  opacity: 1;
  transform: translateY(0) scale(1);
`;

const FloatingLabel = styled.span`
  position: absolute;
  top: -8px;
  left: 12px;
  padding: 0 6px;
  background: white;
  font-size: 12px;
  font-weight: 600;
  color: #0f6f6a;
  z-index: 2;
  opacity: 0;
  transform: translateY(4px) scale(0.98);
  transition: opacity 0.15s ease, transform 0.15s ease;
  pointer-events: none;
  white-space: nowrap;
`;

const FloatingField = styled.div<{ $hasValue?: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;

  @media (max-width: 768px) {
    input,
    textarea {
      font-size: 16px;
    }
  }

  &:focus-within ${FloatingLabel} {
    ${activeFloatingLabelStyles}
  }

  &:focus-within input::placeholder {
    color: transparent;
  }

  &:focus-within textarea::placeholder {
    color: transparent;
  }

  ${({ $hasValue }) =>
    $hasValue &&
    css`
      ${FloatingLabel} {
        ${activeFloatingLabelStyles}
      }

      input::placeholder {
        color: transparent;
      }

      textarea::placeholder {
        color: transparent;
      }
    `}
`;

const RoundSelect = styled(CustomSelect)`
  @media (max-width: 768px) {
    border-radius: 0 !important;

    button,
    [role='button'],
    input {
      border-radius: 0 !important;
    }
  }
`;

const ResultsSection = styled.div`
  display: flex;
  flex-direction: column;
`;

const ResultsCard = styled.div`
  background: white;
  border-radius: 18px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 0;
  height: fit-content;

  @media (max-width: 768px) {
    padding: 18px 16px;
  }

  @media (max-width: 480px) {
    padding: 16px 14px;
    border-radius: 18px;
    box-shadow: 0 10px 20px rgba(0, 0, 0, 0.06);
  }
`;

const ResultsTitle = styled.h3`
  margin: 0 0 12px 0;
  font-size: 18px;
  font-weight: 600;
  color: #111827;
  background: white;
  text-align: left;

  @media (max-width: 768px) {
    font-size: 20px;
    margin-bottom: 10px;
  }

  @media (max-width: 480px) {
    font-size: 18px;
    margin-bottom: 8px;
  }
`;

const ResultItem = styled.div<{ $isLast?: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: ${({ $isLast }) => ($isLast ? 'none' : '1px solid #f3f4f6')};
  background: white;

  @media (max-width: 480px) {
    padding: 5px 0;
    gap: 6px;
  }
`;

const ResultLabel = styled.span`
  color: #6b717c;
  font-size: 14px;
  flex: 1;
  background: white;
  text-align: left;

  @media (max-width: 768px) {
    font-size: 14px;
  }
`;

const ResultValue = styled.span`
  color: #111827;
  font-weight: 600;
  font-size: 14px;

  @media (max-width: 768px) {
    font-size: 14px;
  }
`;

const ResultSpacer = styled.div`
  height: 6px;
`;

const ColorIndicator = styled.div<{ color: 'primary' | 'secondary' }>`
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background-color: ${props => 
    props.color === 'primary' 
      ? 'rgba(0, 125, 136, 1)' 
      : 'rgba(37, 203, 161, 1)'};
  flex-shrink: 0;
`;

const RatioBar = styled.div`
  width: 100%;
  height: 10px;
  background: #d7dbe2;
  border-radius: 5px;
  overflow: hidden;
  margin-top: 10px;
  position: relative;
`;

const RatioDebt = styled.div<{ $percentage: number }>`
  height: 100%;
  width: ${({ $percentage }) => $percentage}%;
  background: rgba(0, 125, 136, 1);
  position: absolute;
  left: 0;
  top: 0;
`;

const RatioOver = styled.div<{ $percentage: number; $offset: number }>`
  height: 100%;
  width: ${({ $percentage }) => $percentage}%;
  background: rgba(37, 203, 161, 1);
  position: absolute;
  left: ${({ $offset }) => $offset}%;
  top: 0;
`;

export default CalculatorPage;
