package com.springboot.fasearch.security;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import com.springboot.fasearch.common.search.SearchTextNormalizer;

import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Predicate;

/**
 * Tìm kiếm an toàn cho tài khoản demo công khai: PII đã được che trong response, nên bộ lọc
 * từ khóa không được biến thành "oracle" dò dần từng ký tự (LIKE %...%) để khôi phục SĐT,
 * email, CCCD hay họ tên thật.
 *
 * <p>Với demo: từ khóa toàn chữ số chỉ khớp ĐÚNG cả SĐT (9-11 số, giữ luồng tra khách ở POS);
 * từ khóa chữ chỉ khớp NGUYÊN TỪ trong họ tên; từ khóa có '@', chữ số lẫn chữ, hoặc ký tự đại diện
 * thì không khớp gì. Không bao giờ khớp email hay CCCD.
 */
public final class DemoSearchScope {

    public enum Kind { NONE, PHONE, WORDS, NO_MATCH }

    public record Query(Kind kind, String phone, List<String> words) {
    }

    private DemoSearchScope() {
    }

    public static Query of(String keyword) {
        if (keyword == null || keyword.isBlank()) {
            return new Query(Kind.NONE, null, List.of());
        }
        String compact = keyword.replaceAll("[\\s.()+-]", "");
        if (!compact.isEmpty() && compact.chars().allMatch(Character::isDigit)) {
            return compact.length() >= 9 && compact.length() <= 11
                    ? new Query(Kind.PHONE, compact, List.of())
                    : new Query(Kind.NO_MATCH, null, List.of());
        }
        String normalized = SearchTextNormalizer.clamp(keyword);
        if (normalized.isEmpty() || !normalized.chars().allMatch(c -> Character.isLetter(c) || c == ' ')) {
            return new Query(Kind.NO_MATCH, null, List.of());
        }
        List<String> words = new ArrayList<>(Arrays.asList(normalized.split(" ")));
        words.removeIf(String::isBlank);
        return words.isEmpty() ? new Query(Kind.NO_MATCH, null, List.of()) : new Query(Kind.WORDS, null, words);
    }

    /** Mọi từ phải là một từ trọn vẹn trong {@code text} (đã chuẩn hóa: chữ thường, bỏ dấu, cách nhau 1 khoảng trắng). */
    public static Predicate wholeWords(CriteriaBuilder cb, Expression<String> text, List<String> words) {
        List<Predicate> all = new ArrayList<>();
        for (String word : words) {
            String w = SearchTextNormalizer.escapeLike(word);
            char esc = SearchTextNormalizer.LIKE_ESCAPE;
            all.add(cb.or(
                    cb.equal(text, word),
                    cb.like(text, w + " %", esc),
                    cb.like(text, "% " + w, esc),
                    cb.like(text, "% " + w + " %", esc)));
        }
        return cb.and(all.toArray(new Predicate[0]));
    }

    /** SQL tương ứng {@link #wholeWords} cho truy vấn JdbcTemplate; thêm tham số vào {@code args}. */
    public static String wholeWordsSql(String column, List<String> words, List<Object> args) {
        List<String> parts = new ArrayList<>();
        for (String word : words) {
            String w = SearchTextNormalizer.escapeLike(word);
            parts.add("(" + column + " = ? or " + column + " like ? escape '\\' or " + column + " like ? escape '\\' or "
                    + column + " like ? escape '\\')");
            args.add(word);
            args.add(w + " %");
            args.add("% " + w);
            args.add("% " + w + " %");
        }
        return "(" + String.join(" and ", parts) + ")";
    }
}
