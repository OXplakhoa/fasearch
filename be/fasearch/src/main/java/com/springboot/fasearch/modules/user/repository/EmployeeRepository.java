package com.springboot.fasearch.modules.user.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.user.entity.Employee;

public interface EmployeeRepository extends JpaRepository<Employee, Long>, JpaSpecificationExecutor<Employee> {

    Optional<Employee> findByPhoneNumber(String phoneNumber);

    @Query("""
            select e from Employee e
            join fetch e.account a
            left join fetch a.role
            where replace(replace(replace(trim(e.phoneNumber), ' ', ''), '.', ''), '-', '') in :phones
            """)
    List<Employee> findAllWithAccountByNormalizedPhoneIn(@Param("phones") Collection<String> phones);

    Optional<Employee> findByCccd(String cccd);

    Optional<Employee> findByAccountId(Long accountId);

    Optional<Employee> findByAccount_Username(String username);
}
