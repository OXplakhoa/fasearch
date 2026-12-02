package com.springboot.fasearch.modules.csv;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;

/** RFC 4180 edge cases of the import parser. */
class CsvParserTest {

    @Test
    void readsBomCrlfQuotesCommasAndEmbeddedNewlines() {
        String text = "\uFEFFTên,Giá\r\n"
                + "\"Áo \"\"đẹp\"\", mùa hè\",150000\r\n"
                + "\"Nhiều\ndòng\",2\r\n";
        List<CsvParser.Row> rows = CsvParser.parse(text.getBytes(StandardCharsets.UTF_8));

        assertEquals(3, rows.size());
        assertEquals(List.of("Tên", "Giá"), rows.get(0).values());
        assertEquals(List.of("Áo \"đẹp\", mùa hè", "150000"), rows.get(1).values());
        assertEquals(List.of("Nhiều\ndòng", "2"), rows.get(2).values());
        assertEquals(1, rows.get(0).rowNumber());
        assertEquals(2, rows.get(1).rowNumber());
        assertEquals(3, rows.get(2).rowNumber());
    }

    @Test
    void acceptsLfOnlyAndKeepsRecordNumbersDespiteBlankLines() {
        String text = "A,B\n\n1,2\n3,4\n";
        List<CsvParser.Row> rows = CsvParser.parse(text.getBytes(StandardCharsets.UTF_8));

        assertEquals(3, rows.size());
        assertEquals(List.of("1", "2"), rows.get(1).values());
        assertEquals(4, rows.get(2).rowNumber());
    }

    @Test
    void trailingNewlineDoesNotCreateAnExtraRow() {
        List<CsvParser.Row> rows = CsvParser.parse("A,B\r\n1,2\r\n".getBytes(StandardCharsets.UTF_8));
        assertEquals(2, rows.size());
        assertEquals(List.of("1", "2"), rows.get(1).values());
    }

    @Test
    void keepsFormulaTextAsDataIncludingTheExportPrefix() {
        List<CsvParser.Row> rows = CsvParser.parse(
                "A\r\n'=1+1\r\n".getBytes(StandardCharsets.UTF_8));
        assertEquals("'=1+1", rows.get(1).values().get(0));
    }

    @Test
    void rejectsNonUtf8WithAnActionableMessage() {
        byte[] windows1258 = {'T', (byte) 0xE1, 'o', ',', '1'};
        AppException failure = assertThrows(AppException.class, () -> CsvParser.parse(windows1258));
        assertEquals(ErrorCode.INVALID_REQUEST, failure.getErrorCode());
        assertTrue(failure.getMessage().contains("CSV UTF-8"));
    }

    @Test
    void rejectsUnterminatedQuote() {
        AppException failure = assertThrows(AppException.class,
                () -> CsvParser.parse("A\r\n\"chưa đóng\r\n".getBytes(StandardCharsets.UTF_8)));
        assertTrue(failure.getMessage().contains("chưa đóng"));
    }

    @Test
    void rejectsTextAfterClosingQuote() {
        AppException failure = assertThrows(AppException.class,
                () -> CsvParser.parse("A\r\n\"x\"y\r\n".getBytes(StandardCharsets.UTF_8)));
        assertTrue(failure.getMessage().contains("sau dấu ngoặc kép"));
    }

    @Test
    void rejectsEmptyFile() {
        AppException failure = assertThrows(AppException.class,
                () -> CsvParser.parse("\uFEFF\r\n\r\n".getBytes(StandardCharsets.UTF_8)));
        assertTrue(failure.getMessage().contains("trống"));
    }

    @Test
    void detectsSemicolonDelimiterFromTheHeader() {
        String text = "\uFEFFTên;Giá\r\n\"Áo; đẹp\";150000,5\r\n";
        List<CsvParser.Row> rows = CsvParser.parse(text.getBytes(StandardCharsets.UTF_8));

        assertEquals(List.of("Tên", "Giá"), rows.get(0).values());
        assertEquals(List.of("Áo; đẹp", "150000,5"), rows.get(1).values());
    }

    @Test
    void skipsExcelSepHintAndHashGuidanceLinesButKeepsRecordNumbers() {
        String text = "\uFEFFsep=;\r\nA;B\r\n# ghi chú, có dấu phẩy\r\n1;2\r\n";
        List<CsvParser.Row> rows = CsvParser.parse(text.getBytes(StandardCharsets.UTF_8));

        assertEquals(2, rows.size());
        assertEquals(List.of("A", "B"), rows.get(0).values());
        assertEquals(List.of("1", "2"), rows.get(1).values());
        assertEquals(3, rows.get(1).rowNumber());
    }

    @Test
    void ourOwnCommaExportWithSepHintParsesBack() {
        String text = "\uFEFFsep=,\r\nMã,Tên\r\n1,\"Áo, thun\"\r\n";
        List<CsvParser.Row> rows = CsvParser.parse(text.getBytes(StandardCharsets.UTF_8));

        assertEquals(List.of("Mã", "Tên"), rows.get(0).values());
        assertEquals(List.of("1", "Áo, thun"), rows.get(1).values());
    }

    @Test
    void dataRowWhoseNameStartsWithHashIsKept() {
        String text = "Tên;Danh mục;Giá\r\n#1 Áo thun;Áo thun;150000\r\n\"#Hashtag tee\";Áo thun;99000\r\n# chỉ là ghi chú\r\n";
        List<CsvParser.Row> rows = CsvParser.parse(text.getBytes(StandardCharsets.UTF_8));

        assertEquals(3, rows.size());
        assertEquals(List.of("#1 Áo thun", "Áo thun", "150000"), rows.get(1).values());
        assertEquals("#Hashtag tee", rows.get(2).values().get(0));
        assertEquals(3, rows.get(2).rowNumber());
    }

    @Test
    void nonStandardSepHintFallsBackToAutoDetect() {
        String spaced = "sep=; \r\nTên;Giá\r\nÁo, đẹp;1\r\n";
        assertEquals(List.of("Tên", "Giá"), CsvParser.parse(spaced.getBytes(StandardCharsets.UTF_8)).get(0).values());
        String tab = "sep=\t\r\nTên;Giá\r\nÁo;1\r\n";
        assertEquals(List.of("Áo", "1"), CsvParser.parse(tab.getBytes(StandardCharsets.UTF_8)).get(1).values());
    }

    @Test
    void ourSemicolonExportParsesBack() throws Exception {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        CsvWriter writer = new CsvWriter(out);
        writer.row("Mã", "Tên");
        writer.row(1, "Áo, thun; đẹp");
        writer.flush();
        List<CsvParser.Row> rows = CsvParser.parse(out.toByteArray());

        assertEquals(List.of("Mã", "Tên"), rows.get(0).values());
        assertEquals(List.of("1", "Áo, thun; đẹp"), rows.get(1).values());
    }
}
